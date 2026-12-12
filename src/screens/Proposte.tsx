// Spese proposte dalle email (bollette, avvisi di addebito): le scrive nel foglio personale lo script di Gmail.
// Qui si confermano (diventano movimenti, nella contabilità Personale o di Famiglia) o si scartano.
import { Info } from '../ui/comuni';
import { useState } from 'react';
import { storeFamiglia, storePersonale, useStatoDi, type Stato } from '../data/store';
import { dataBreve, euro, oggi } from '../data/calc';
import type { Proposta } from '../data/types';
import { TestataChiara, toast } from '../ui/comuni';
import { autoreDi, giaInFamiglia } from '../data/famiglia';

type Contab = 'personale' | 'famiglia';
const norm = (t?: string) => (t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

/** Proposta già confermata dallo stesso mittente: da lì prendo contabilità, conto e categoria. */
function precedente(p: Proposta, tutte: Proposta[], pers: Stato, fam: Stato) {
  // Prima lo stesso mittente (es. «PayPal · Negozio»); altrimenti la stessa fonte (es. «Amazon · …»): da lì solo il conto.
  const base = (t: string) => norm(t.split('·')[0]);
  const ordina = (l: Proposta[]) => l.sort((a, b) => b.ricevutaIl.localeCompare(a.ricevutaIl));
  const fatte = tutte.filter((x) => x.id !== p.id && x.stato === 'accettata' && x.movimentoId);
  const stesse = ordina(fatte.filter((x) => norm(x.mittente) === norm(p.mittente)));
  const soloConto = !stesse.length;
  const prima = stesse.length ? stesse : ordina(fatte.filter((x) => base(x.mittente) === base(p.mittente)));
  for (const x of prima) {
    const mp = pers.movimenti.find((m) => m.id === x.movimentoId && !m.eliminato);
    if (mp?.comune) return { contab: 'famiglia' as Contab, contoId: `p:${mp.contoId}`, categoriaId: soloConto ? undefined : mp.categoriaFamigliaId };
    if (mp) return { contab: 'personale' as Contab, contoId: mp.contoId, categoriaId: soloConto ? undefined : mp.categoriaId };
    const mf = fam.movimenti.find((m) => m.id === x.movimentoId && !m.eliminato);
    if (mf) return { contab: 'famiglia' as Contab, contoId: mf.contoId, categoriaId: soloConto ? undefined : mf.categoriaId };
  }
  return null;
}

export function Proposte() {
  const pers = useStatoDi('personale');
  const [vedi, setVedi] = useState<'nuove' | 'tutte'>('nuove');
  const nuove = pers.proposte.filter((p) => p.stato === 'nuova').sort((a, b) => (a.scadenza ?? a.ricevutaIl).localeCompare(b.scadenza ?? b.ricevutaIl));
  const fatte = pers.proposte.filter((p) => p.stato !== 'nuova').sort((a, b) => b.ricevutaIl.localeCompare(a.ricevutaIl)).slice(0, 30);
  return (
    <>
      <TestataChiara titolo="Spese dalle email">
        <div className="schede" role="tablist">
          <button type="button" role="tab" aria-selected={vedi === 'nuove'} onClick={() => setVedi('nuove')}>Da confermare{nuove.length ? ` (${nuove.length})` : ''}</button>
          <button type="button" role="tab" aria-selected={vedi === 'tutte'} onClick={() => setVedi('tutte')}>Già gestite</button>
        </div>
      </TestataChiara>
      <main className="pagina">
        {vedi === 'nuove' && (nuove.length === 0
          ? <div className="vuoto">Nessuna spesa da confermare. Le bollette arrivate per email compaiono qui (e con una notifica) dopo la sincronizzazione.</div>
          : nuove.map((p) => <SchedaProposta key={p.id} p={p} />))}
        {vedi === 'tutte' && (fatte.length === 0 ? <div className="vuoto">Ancora nulla.</div> : (
          <div className="scheda">
            {fatte.map((p) => (
              <div key={p.id} className="riga">
                <div className="corpo"><div className="titolo">{p.mittente}</div><div className="sotto">{p.stato === 'accettata' ? 'Registrata' : 'Scartata'} · email del {dataBreve(p.ricevutaIl.slice(0, 10))}</div></div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className="importo num">{p.importo ? euro(p.importo) : '—'}</span>
                  {p.stato === 'scartata' && <button type="button" className="link" style={{ minHeight: 44 }} onClick={() => storePersonale.esitoProposta(p.id, { stato: 'nuova' })}>Ripristina</button>}
                </div>
              </div>
            ))}
          </div>
        ))}
      </main>
    </>
  );
}

function SchedaProposta({ p }: { p: Proposta }) {
  const pers = useStatoDi('personale');
  const fam = useStatoDi('famiglia');
  const famigliaAttiva = (fam.impostazioni.membri?.length ?? 0) > 0;
  const prec = precedente(p, pers.proposte, pers, fam);
  const contabIniziale: Contab = prec?.contab ?? (p.contabilita === 'famiglia' && famigliaAttiva ? 'famiglia' : 'personale');
  const [contab, setContab] = useState<Contab>(contabIniziale);
  const st = contab === 'famiglia' ? fam : pers;
  const conti = st.conti.filter((c) => c.attivo && !c.membro);
  const categorie = st.categorie.filter((c) => c.tipo === 'spesa' && c.attiva);

  const suggerisci = (c: Contab) => {
    const s = c === 'famiglia' ? fam : pers;
    const usaPrec = prec && prec.contab === c;
    if (usaPrec && prec.contoId?.startsWith('p:')) {
      return { contoId: prec.contoId, categoriaId: (prec.categoriaId && s.categorie.some((x) => x.id === prec.categoriaId) ? prec.categoriaId : '') };
    }
    const conto = (usaPrec && s.conti.find((x) => x.id === prec.contoId))
      || (p.contoSuggerito && s.conti.find((x) => x.attivo && norm(x.nome).includes(norm(p.contoSuggerito))))
      || s.conti.find((x) => x.id === s.impostazioni.contoPredefinitoId) || s.conti.find((x) => x.attivo && !x.membro);
    const cat = (usaPrec && s.categorie.find((x) => x.id === prec.categoriaId))
      || (p.categoriaSuggerita && s.categorie.find((x) => x.tipo === 'spesa' && x.attiva && norm(x.nome) === norm(p.categoriaSuggerita)))
      || (p.categoriaSuggerita && s.categorie.find((x) => x.tipo === 'spesa' && x.attiva && (norm(x.nome).includes(norm(p.categoriaSuggerita)) || norm(p.categoriaSuggerita).includes(norm(x.nome)))));
    return { contoId: conto?.id ?? '', categoriaId: cat?.id ?? '' };
  };
  const iniz = suggerisci(contabIniziale);
  const [contoId, setContoId] = useState(iniz.contoId);
  const [categoriaId, setCategoriaId] = useState(iniz.categoriaId);
  const [importo, setImporto] = useState(p.importo ? String(p.importo).replace('.', ',') : '');
  const [data, setData] = useState(p.scadenza || p.ricevutaIl.slice(0, 10) || oggi());
  const [descrizione, setDescrizione] = useState(p.mittente);
  const [salvo, setSalvo] = useState(false);
  const [confermaDoppione, setConfermaDoppione] = useState(false);
  const valore = Math.round((Number(importo.replace(/\./g, '').replace(',', '.')) || 0) * 100) / 100;
  // Già in Famiglia? (es. la stessa bolletta confermata dall'altro componente)
  const simili = contab === 'famiglia' && valore > 0 ? giaInFamiglia(valore, data, [`pers-email-${p.id}`]) : [];

  function cambiaContab(c: Contab) {
    setContab(c);
    const sug = suggerisci(c);
    setContoId(sug.contoId); setCategoriaId(sug.categoriaId);
  }

  async function registra() {
    const v = valore;
    if (v <= 0) return toast("Scrivi l'importo");
    if (!contoId) return toast('Scegli il conto');
    if (!categoriaId) return toast('Scegli la categoria');
    if (simili.length && !confermaDoppione) { setConfermaDoppione(true); return; }
    setSalvo(true);
    try {
      const id = `email-${p.id}`;
      const base = { id, data, tipo: 'spesa' as const, importo: v, descrizione: descrizione.trim() || p.mittente, note: `Dall'email${p.oggetto ? ` «${p.oggetto}»` : ''}` };
      if (contab === 'famiglia' && contoId.startsWith('p:')) {
        // Spesa della Famiglia pagata dal mio conto: spesa comune anticipata (entra da sola nella Famiglia).
        await storePersonale.salvaMovimento({ ...base, contoId: contoId.slice(2), comune: true, quotaComune: 1, statoComune: 'da_rimborsare', categoriaFamigliaId: categoriaId });
      } else {
        await (contab === 'famiglia' ? storeFamiglia : storePersonale).salvaMovimento({ ...base, contoId, categoriaId });
      }
      await storePersonale.esitoProposta(p.id, { stato: 'accettata', movimentoId: id });
      toast(`Registrata${contab === 'famiglia' ? ' nella Famiglia' : ''}`);
    } finally { setSalvo(false); }
  }

  /** È la stessa spesa già registrata in Famiglia: la proposta è gestita, senza un nuovo movimento. */
  async function eLaStessa(id: string) {
    await storePersonale.esitoProposta(p.id, { stato: 'accettata', movimentoId: id });
    toast('Segnata come già registrata');
  }

  const macro = [...new Set(categorie.map((c) => c.macro))];
  return (
    <section className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
        <div style={{ minWidth: 0 }}>
          <b style={{ fontSize: 16 }}>{p.mittente}</b>
          {p.oggetto && <div className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.oggetto}</div>}
        </div>
        <b className="num" style={{ fontSize: 18 }}>{p.importo ? euro(p.importo) : '—'}</b>
      </div>
      <div className="small muted">Email del {dataBreve(p.ricevutaIl.slice(0, 10))}{p.scadenza ? ` · scadenza ${dataBreve(p.scadenza)}` : ''}{!p.importo ? ' · importo non trovato: scrivilo tu' : ''}</div>
      {famigliaAttiva && (
        <div className="segmenti" role="group" aria-label="Contabilità">
          <button type="button" aria-pressed={contab === 'personale'} onClick={() => cambiaContab('personale')}>Personale</button>
          <button type="button" aria-pressed={contab === 'famiglia'} onClick={() => cambiaContab('famiglia')} style={contab === 'famiglia' ? { color: 'var(--famiglia)' } : undefined}>Famiglia</button>
        </div>
      )}
      <div className="due">
        <label className="campo">Importo<input inputMode="decimal" value={importo} onChange={(e) => setImporto(e.target.value)} placeholder="0,00" /></label>
        <label className="campo">Data<input type="date" value={data} onChange={(e) => setData(e.target.value)} /></label>
      </div>
      <label className="campo"><span style={{ display: 'flex', alignItems: 'center' }}>{contab === 'famiglia' ? 'Pagata con' : 'Conto'}{contab === 'famiglia' && <Info a="email/famiglia" piccola etichetta="Istruzioni: pagata da me" />}</span>
        <select value={contoId} onChange={(e) => setContoId(e.target.value)}>
          <option value="">Scegli…</option>
          {contab === 'famiglia' ? (
            <>
              <optgroup label="Conti della Famiglia">{conti.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</optgroup>
              <optgroup label="Pagata da me (spesa comune anticipata)">{pers.conti.filter((c) => c.attivo && c.id !== 'c-comune').map((c) => <option key={c.id} value={`p:${c.id}`}>{c.nome}</option>)}</optgroup>
            </>
          ) : conti.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </label>
      {contab === 'famiglia' && contoId.startsWith('p:') && <div className="small muted">Spesa comune pagata da te: resta un credito verso la Famiglia fino al rimborso (Regola i conti).</div>}
      <label className="campo">Categoria
        <select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
          <option value="">Scegli…</option>
          {macro.map((m) => <optgroup key={m} label={m}>{categorie.filter((c) => c.macro === m).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</optgroup>)}
        </select>
      </label>
      <label className="campo">Descrizione<input value={descrizione} onChange={(e) => setDescrizione(e.target.value)} /></label>
      {simili.length > 0 && (
        <div className="avviso-famiglia small" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <b style={{ display: 'flex', alignItems: 'center' }}>Forse è già nella Famiglia:<Info a="email/doppione" piccola /></b>
          {simili.map((m) => (
            <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
              <span>{m.descrizione || 'Spesa'} · {euro(m.importo)} · {dataBreve(m.data)}{autoreDi(m) ? ` · registrata da ${autoreDi(m)}` : ''}</span>
              <button type="button" className="link" style={{ minHeight: 44, flex: '0 0 auto' }} onClick={() => eLaStessa(m.id)}>È la stessa</button>
            </div>
          ))}
          {confermaDoppione && <span>Se è un'altra spesa, tocca «Registra comunque».</span>}
        </div>
      )}
      <div className="due">
        <button type="button" className="btn bordo" onClick={() => storePersonale.esitoProposta(p.id, { stato: 'scartata' })}>Scarta</button>
        <button type="button" className="btn pieno" disabled={salvo} onClick={registra}>{simili.length && confermaDoppione ? 'Registra comunque' : 'Registra'}</button>
      </div>
      {p.link && <a className="link small" href={p.link} target="_blank" rel="noopener" style={{ alignSelf: 'flex-start', minHeight: 32 }}>Apri l'email</a>}
    </section>
  );
}

import { Info } from '../ui/comuni';
import { useState } from 'react';
import { nuovoId, store, useContabilita, useStato, useStatoDi } from '../data/store';
import { MotivoBonifico, OpzioniContiAltri } from '../ui/ContiAltri';
import { PREFISSO_FAMIGLIA, PREFISSO_MEMBRO } from '../data/famiglia';
import type { Ricorrente, TipoMovimento } from '../data/types';
import { dataBreve, euro, oggi } from '../data/calc';
import { FREQUENZE, prossimaScadenza } from '../data/scadenze';
import { Selettore, toast } from '../ui/comuni';

const CAUSALI = [
  { v: 'contributo_famiglia', t: 'Contributo Famiglia' }, { v: 'addebito_carta', t: 'Addebito carta' },
  { v: 'prelievo', t: 'Prelievo contanti' }, { v: 'altro', t: 'Tra conti' },
] as const;

export function ElencoRicorrenti() {
  const s = useStato();
  const fam = useStatoDi('famiglia');
  const [aperta, setAperta] = useState<Ricorrente | null>(null);
  const nomeConto = new Map([...s.conti.map((c) => [c.id, c.nome] as const), ...fam.conti.map((c) => [PREFISSO_FAMIGLIA + c.id, `${c.nome} (Famiglia)`] as const)]);
  if (aperta) return <FormRicorrente r={aperta} chiudi={() => setAperta(null)} />;
  const nuova = (): Ricorrente => ({
    id: nuovoId(), descrizione: '', tipo: 'spesa', importo: 0, contoId: s.conti.find((c) => c.attivo && c.tipo !== 'carta')?.id ?? '',
    frequenza: 'mensile', inizio: oggi(), automatica: false, attiva: true,
  });
  const ordinate = [...s.ricorrenti].sort((a, b) => Number(b.attiva) - Number(a.attiva) || (prossimaScadenza(a, oggi()) ?? '9').localeCompare(prossimaScadenza(b, oggi()) ?? '9'));
  return (
    <>
      <p className="small muted" style={{ margin: 0, fontSize: 13 }}>Mutuo, abbonamenti, asilo, contributo al conto comune: alla scadenza il movimento si crea da solo oppure arriva in Home da confermare.</p>
      <div className="scheda">
        {ordinate.length === 0 && <div className="vuoto">Nessuna spesa ricorrente.</div>}
        {ordinate.map((r) => {
          const prossima = prossimaScadenza(r, oggi());
          return (
            <button type="button" key={r.id} className="riga" onClick={() => setAperta(r)} style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--line-soft)', textAlign: 'left', opacity: r.attiva ? 1 : 0.5 }}>
              <div className="corpo">
                <div className="titolo">{r.descrizione}</div>
                <div className="sotto">{FREQUENZE.find((f) => f.v === r.frequenza)?.t} · {nomeConto.get(r.contoId)} · {r.automatica ? 'automatica' : 'da confermare'}{prossima ? ` · prossima ${dataBreve(prossima)}` : ' · terminata'}</div>
              </div>
              <div className={`importo num ${r.tipo === 'entrata' ? 'ok-text' : ''}`}>{euro(r.importo)}</div>
            </button>
          );
        })}
      </div>
      <button type="button" className="btn pieno largo" onClick={() => setAperta(nuova())}>Nuova ricorrente</button>
    </>
  );
}

function FormRicorrente({ r: iniziale, chiudi }: { r: Ricorrente; chiudi: () => void }) {
  const s = useStato();
  const [r, setR] = useState<Ricorrente>(iniziale);
  const [importo, setImporto] = useState(iniziale.importo ? String(iniziale.importo).replace('.', ',') : '');
  const set = (p: Partial<Ricorrente>) => setR({ ...r, ...p });
  const conti = s.conti.filter((c) => c.attivo);
  const categorie = s.categorie.filter((c) => c.attiva && c.tipo === (r.tipo === 'entrata' ? 'entrata' : 'spesa'));
  const esiste = s.ricorrenti.some((x) => x.id === r.id);
  const contab = useContabilita();
  // Conti dell'altra contabilità: da un conto della Famiglia (Personale) o verso un componente (Famiglia).
  const daFam = r.tipo === 'giroconto' && contab === 'personale' && r.contoId.startsWith(PREFISSO_FAMIGLIA);
  const versoFam = r.tipo === 'giroconto' && contab === 'personale' && !!r.contoDestId?.startsWith(PREFISSO_FAMIGLIA);
  const versoMembro = r.tipo === 'giroconto' && contab === 'famiglia' && !!r.contoDestId?.startsWith(PREFISSO_MEMBRO);
  const conMotivo = daFam || versoMembro;
  const modo = r.causale === 'rimborso_componente' ? 'rimborso' : 'restituzione';

  async function salva() {
    const v = Math.round((Number(importo.replace(/\./g, '').replace(',', '.')) || 0) * 100) / 100;
    if (!r.descrizione.trim() || v <= 0) return toast('Descrizione e importo sono obbligatori');
    if (!r.contoId) return toast('Scegli il conto');
    if (r.tipo === 'giroconto' && (!r.contoDestId || r.contoDestId === r.contoId)) return toast('Scegli il conto di destinazione');
    if (r.tipo !== 'giroconto' && !r.categoriaId) return toast('Scegli la categoria');
    if (daFam && versoFam) return toast('Per un giroconto tra due conti della Famiglia usa la contabilità di Famiglia');
    await store.salvaRicorrente({ ...r, descrizione: r.descrizione.trim(), importo: v, ...(r.tipo === 'giroconto' ? { categoriaId: undefined, causale: conMotivo ? (modo === 'rimborso' ? 'rimborso_componente' : 'restituzione_contributo') : versoFam ? 'contributo_famiglia' : r.causale ?? (contab === 'famiglia' ? 'altro' : 'contributo_famiglia') } : { contoDestId: undefined, causale: undefined }) });
    toast('Ricorrente salvata');
    chiudi();
  }

  return (
    <>
      <Selettore etichetta="Tipo" valore={r.tipo} onCambia={(t: TipoMovimento) => set({ tipo: t, categoriaId: undefined })} valori={[{ v: 'spesa', t: 'Spesa' }, { v: 'entrata', t: 'Entrata' }, { v: 'giroconto', t: 'Giroconto' }]} />
      <label className="campo">Descrizione<input value={r.descrizione} onChange={(e) => set({ descrizione: e.target.value })} placeholder="Es. Rata mutuo" /></label>
      <div className="due">
        <label className="campo">Importo (€)<input inputMode="decimal" value={importo} onChange={(e) => setImporto(e.target.value)} /></label>
        <label className="campo">Frequenza
          <select value={r.frequenza} onChange={(e) => set({ frequenza: e.target.value as Ricorrente['frequenza'] })}>{FREQUENZE.map((f) => <option key={f.v} value={f.v}>{f.t}</option>)}</select>
        </label>
      </div>
      <div className="due">
        <label className="campo">Prima scadenza<input type="date" value={r.inizio} onChange={(e) => set({ inizio: e.target.value })} /></label>
        <label className="campo">Fine (facoltativa)<input type="date" value={r.fine ?? ''} onChange={(e) => set({ fine: e.target.value || undefined })} /></label>
      </div>
      <label className="campo">{r.tipo === 'giroconto' ? 'Da' : 'Conto'}
        <select value={r.contoId} onChange={(e) => set({ contoId: e.target.value })}>
          {conti.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          {r.tipo === 'giroconto' && contab === 'personale' && <OpzioniContiAltri contabilita="personale" />}
        </select>
      </label>
      {r.tipo === 'giroconto' ? (
        <>
          <label className="campo">A
            <select value={r.contoDestId ?? ''} onChange={(e) => set({ contoDestId: e.target.value })}>
              <option value="">Scegli</option>{conti.filter((c) => c.id !== r.contoId).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              {contab === 'famiglia' ? <OpzioniContiAltri contabilita="famiglia" /> : !daFam && <OpzioniContiAltri contabilita="personale" escludi={r.contoId} />}
            </select>
          </label>
          {conMotivo ? <MotivoBonifico valore={modo} onCambia={(v) => set({ causale: v === 'rimborso' ? 'rimborso_componente' : 'restituzione_contributo' })} />
            : versoFam ? <div className="small muted">Verso un conto della Famiglia: conta come contributo alla Famiglia.</div>
            : contab === 'personale' ? (
              <label className="campo">Causale
                <select value={r.causale ?? 'contributo_famiglia'} onChange={(e) => set({ causale: e.target.value as Ricorrente['causale'] })}>{CAUSALI.map((c) => <option key={c.v} value={c.v}>{c.t}</option>)}</select>
              </label>
            ) : null}
        </>
      ) : (
        <label className="campo">Categoria
          <select value={r.categoriaId ?? ''} onChange={(e) => set({ categoriaId: e.target.value })}>
            <option value="">Scegli</option>
            {[...new Set(categorie.map((c) => c.macro))].map((m) => (
              <optgroup key={m} label={m}>{categorie.filter((c) => c.macro === m).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</optgroup>
            ))}
          </select>
        </label>
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: -12 }}><Info a="altro/ricorrenti" piccola etichetta="Istruzioni: ricorrenti automatiche" /></div>
      <button type="button" className="interruttore" aria-pressed={r.automatica} onClick={() => set({ automatica: !r.automatica })}><span className="traccia" />{r.automatica ? 'Si registra da sola alla scadenza' : 'Arriva in Home da confermare'}</button>
      <p className="small muted" style={{ margin: 0 }}>Consiglio: automatica per gli importi fissi (mutuo, abbonamenti), da confermare per quelli che cambiano (bollette).</p>
      <button type="button" className="btn pieno largo" onClick={salva}>Salva</button>
      {esiste && <button type="button" className="btn pericolo largo" onClick={async () => { await store.salvaRicorrente({ ...r, attiva: !r.attiva }); toast(r.attiva ? 'Ricorrente sospesa' : 'Ricorrente riattivata'); chiudi(); }}>{r.attiva ? 'Sospendi (i movimenti già creati restano)' : 'Riattiva'}</button>}
      <button type="button" className="btn bordo largo" onClick={chiudi}>Annulla</button>
    </>
  );
}

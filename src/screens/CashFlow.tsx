import { useMemo, useState } from 'react';
import { store, useStato } from '../data/store';
import { andamentoCassa, cashFlow, chiavePeriodo, dataBreve, euro, oggi, periodoDi, spostaPeriodo, type RigaCashFlow } from '../data/calc';
import type { Previsione } from '../data/types';
import { Icona, toast } from '../ui/comuni';

// Cash Flow per periodo stipendio: previsto vs effettivo per voce, cassa al netto delle carte, andamento previsto.
export function CashFlowVista() {
  const s = useStato();
  const g = s.impostazioni.giornoInizioPeriodo;
  const [delta, setDelta] = useState(0);
  const [aperta, setAperta] = useState<string | null>(null);
  const oggiIso = oggi();
  const p = spostaPeriodo(periodoDi(oggiIso, g), delta, g);
  const cf = useMemo(() => cashFlow(p, s.movimenti, s.categorie, s.conti, s.previsioni, oggiIso), [s.movimenti, s.categorie, s.conti, s.previsioni, p.inizio]);
  const andamento = useMemo(() => andamentoCassa(p, s.conti, s.movimenti, s.previsioni, oggiIso, s.categorie, g), [s.conti, s.movimenti, s.previsioni, s.categorie, p.inizio, g]);
  const chiave = chiavePeriodo(p);
  const futuro = p.inizio > oggiIso;
  const previsione = (voce: string) => cf.previsioni.find((x) => x.voce === voce);

  async function copiaDa(tipo: 'previsto' | 'consuntivo') {
    const pp = spostaPeriodo(p, -1, g);
    const prec = cashFlow(pp, s.movimenti, s.categorie, s.conti, s.previsioni, oggiIso);
    const voci = [...prec.entrate, ...prec.uscite].filter((r) => r[tipo] !== 0);
    if (voci.length === 0) return toast('Il periodo precedente è vuoto');
    if (cf.previsioni.length && !confirm('Sostituire la previsione di questo periodo?')) return;
    const vecchie = cf.previsioni.map((x) => ({ ...x, importo: 0 }));
    const notePrec = new Map(prec.previsioni.map((x) => [x.voce, x]));
    await store.salvaPrevisioni([...vecchie, ...voci.map((r) => ({
      id: `${chiave}|${r.voce}`, periodo: chiave, voce: r.voce, importo: Math.round(r[tipo]),
      ...(tipo === 'previsto' && notePrec.get(r.voce)?.nota ? { nota: notePrec.get(r.voce)!.nota } : {}),
    }))]);
    toast('Previsione aggiornata');
  }

  const tabella = (titolo: string, righe: RigaCashFlow[], entrata: boolean, vociLibere: string[]) => (
    <section className="sezione" style={{ gap: 6 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr 1fr 0.9fr', gap: 6, fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4 }} className="muted">
        <span>{titolo}</span><span style={{ textAlign: 'right' }}>Previsto</span><span style={{ textAlign: 'right' }}>Effettivo</span><span style={{ textAlign: 'right' }}>Diff.</span>
      </div>
      <div className="scheda" style={{ padding: '2px 12px' }}>
        {righe.length === 0 && <div className="vuoto">Nessuna voce</div>}
        {righe.map((r) => {
          const d = entrata ? r.consuntivo - r.previsto : r.previsto - r.consuntivo;
          const pr = previsione(r.voce);
          return (
            <div key={r.voce} style={{ borderBottom: '1px solid var(--line-soft)' }}>
              <button type="button" onClick={() => setAperta(aperta === r.voce ? null : r.voce)} aria-expanded={aperta === r.voce}
                style={{ width: '100%', display: 'grid', gridTemplateColumns: '1.6fr 1fr 1fr 0.9fr', gap: 6, fontSize: 13, padding: '9px 0', alignItems: 'center', background: 'none', border: 0, textAlign: 'left' }}>
                <span>
                  {r.voce}
                  {(pr?.nota || pr?.data) && <span className="small muted" style={{ display: 'block', fontSize: 11.5 }}>{[pr.data ? dataBreve(pr.data) : '', pr.nota ?? ''].filter(Boolean).join(' · ')}</span>}
                </span>
                <span className="num" style={{ textAlign: 'right', color: 'var(--muted)', borderBottom: '1px dashed #C9C6BE', paddingBottom: 2 }}>{r.previsto ? euro(r.previsto) : '—'}</span>
                <span className="num" style={{ textAlign: 'right' }}>{euro(r.consuntivo)}</span>
                <span className={`num ${d > 0.5 ? 'ok-text' : d < -0.5 ? 'bad-text' : 'muted'}`} style={{ textAlign: 'right', fontWeight: 600 }}>
                  {r.previsto && !futuro ? `${d >= 0 ? '+' : '−'}${Math.round(Math.abs(d)).toLocaleString('it-IT')}` : ''}
                </span>
              </button>
              {aperta === r.voce && <EditorPrevisione chiave={chiave} voce={r.voce} attuale={pr} chiudi={() => setAperta(null)} />}
            </div>
          );
        })}
        {aperta === `+${titolo}` && <NuovaVoce chiave={chiave} voci={vociLibere} chiudi={() => setAperta(null)} />}
      </div>
      {vociLibere.length > 0 && aperta !== `+${titolo}` && (
        <button type="button" className="link" style={{ alignSelf: 'flex-start', padding: '6px 0', minHeight: 36 }} onClick={() => setAperta(`+${titolo}`)}>+ Previsione su un'altra voce</button>
      )}
    </section>
  );

  const n = (x: number | null) => (x === null ? '—' : euro(x));
  const finaleP = cf.cassaIniziale !== null ? cf.cassaIniziale + cf.totali.entrateP - cf.totali.usciteP : null;
  const riga = (t: string, a: string, b: string, stile: 'normale' | 'forte' | 'sotto' = 'normale', rossoA = false, rossoB = false) => {
    const fs = stile === 'sotto' ? 13 : 14, fw = stile === 'forte' ? 700 : 400;
    return (
      <>
        <span style={{ fontWeight: fw, color: stile === 'sotto' ? 'var(--muted)' : undefined, fontSize: fs, paddingLeft: stile === 'sotto' ? 10 : 0 }}>{t}</span>
        <span className={`num ${rossoA ? 'bad-text' : ''}`} style={{ textAlign: 'right', fontWeight: fw, fontSize: fs }}>{a}</span>
        <span className={`num ${rossoB ? 'bad-text' : ''}`} style={{ textAlign: 'right', fontWeight: fw, fontSize: fs, color: stile === 'forte' && !rossoB ? 'var(--accent)' : undefined }}>{b}</span>
      </>
    );
  };
  const libere = vociLibere(s, cf.entrate.map((r) => r.voce), cf.uscite.map((r) => r.voce));

  return (
    <>
      <div className="scheda" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
        <button type="button" className="icona-btn" aria-label="Periodo precedente" onClick={() => { setDelta(delta - 1); setAperta(null); }}><Icona nome="sx" size={18} /></button>
        <div style={{ textAlign: 'center' }}><b>Periodo di {p.etichetta.toLowerCase()}</b><div className="small muted">{p.intervallo} · inizio il {g} del mese</div></div>
        <button type="button" className="icona-btn" aria-label="Periodo successivo" onClick={() => { setDelta(delta + 1); setAperta(null); }}><Icona nome="dx" size={18} /></button>
      </div>

      <section className="scheda pad">
        <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1fr', gap: '7px 6px', alignItems: 'baseline' }}>
          <span /><span className="small muted" style={{ textAlign: 'right' }}>Previsto</span><span className="small muted" style={{ textAlign: 'right' }}>Effettivo</span>
          {riga(futuro ? 'Saldo conti oggi' : 'Saldo conti', n(cf.contiIniziale), futuro ? '—' : n(cf.contiIniziale), 'sotto')}
          {riga('− Carte da addebitare', cf.carteIniziale === null ? '—' : euro(-cf.carteIniziale), futuro || cf.carteIniziale === null ? '—' : euro(-cf.carteIniziale), 'sotto')}
          {riga(futuro ? 'Cassa netta di oggi' : 'Cassa netta iniziale', n(cf.cassaIniziale), futuro ? '—' : n(cf.cassaIniziale), 'normale', (cf.cassaIniziale ?? 0) < 0, !futuro && (cf.cassaIniziale ?? 0) < 0)}
          {riga('+ Entrate', euro(cf.totali.entrateP), euro(cf.totali.entrateC))}
          {riga('− Uscite', euro(cf.totali.usciteP), euro(cf.totali.usciteC))}
          {cf.altriMovimenti !== null && Math.abs(cf.altriMovimenti) >= 0.01 && riga('± Giroconti e altro', '', `${cf.altriMovimenti > 0 ? '+' : ''}${euro(cf.altriMovimenti)}`)}
          {riga('Cassa netta finale', n(finaleP), n(cf.cassaFinale), 'forte', (finaleP ?? 0) < 0, (cf.cassaFinale ?? 0) < 0)}
        </div>
        <p className="small muted" style={{ margin: '10px 0 0' }}>
          {cf.cassaIniziale === null
            ? 'La cassa si calcola dai saldi di apertura (1° dicembre 2026) in poi; prima di allora trovi solo entrate e uscite.'
            : <>Cassa netta = conti "Nel Cash Flow" meno le carte che vi verranno addebitate. Le spese con carta contano come uscite quando le fai.{futuro ? ' Periodo non ancora iniziato: la previsione parte dalla situazione di oggi.' : ''}</>}
        </p>
      </section>

      {andamento && andamento.eventi.length > 0 && (
        <section className="sezione" style={{ gap: 6 }}>
          <h2>Saldo dei conti giorno per giorno</h2>
          <div className="scheda" style={{ padding: '4px 12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '8px 0', borderBottom: '1px solid var(--line-soft)' }} className="muted">
              <span>Oggi</span><span className="num">{euro(andamento.iniziale)}</span>
            </div>
            {andamento.eventi.map((e, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '52px 1fr auto', gap: 8, fontSize: 13, padding: '8px 0', borderBottom: '1px solid var(--line-soft)', alignItems: 'baseline' }}>
                <span className="muted">{dataBreve(e.data)}</span>
                <span>{e.descrizione} <span className={`num ${e.importo > 0 ? 'ok-text' : ''}`} style={{ whiteSpace: 'nowrap' }}>{e.importo > 0 ? '+' : '−'}{euro(Math.abs(e.importo))}</span></span>
                <b className={`num ${e.saldo < 0 ? 'bad-text' : ''}`} style={{ whiteSpace: 'nowrap' }}>{euro(e.saldo)}</b>
              </div>
            ))}
          </div>
          {andamento.minimo && andamento.minimo.saldo < 0 && (
            <div className="small bad-text" style={{ fontWeight: 600 }}>Il saldo scende sotto zero il {dataBreve(andamento.minimo.data)} ({euro(andamento.minimo.saldo)}).</div>
          )}
          <div className="small muted">Contano gli addebiti delle carte e le previsioni con una data; lo stipendio senza data si considera accreditato il {g}. Le altre uscite previste senza data restano fuori da questo elenco.</div>
        </section>
      )}

      {tabella('Entrate', cf.entrate, true, libere.entrate)}
      {tabella('Uscite', cf.uscite, false, libere.uscite)}
      <p className="small muted" style={{ margin: 0 }}>Tocca una voce per cambiare il previsto, aggiungere una nota o la data prevista.</p>
      <div className="due">
        <button type="button" className="btn bordo" onClick={() => copiaDa('previsto')}>Copia previsto del periodo prima</button>
        <button type="button" className="btn bordo" onClick={() => copiaDa('consuntivo')}>Previsto = effettivo del periodo prima</button>
      </div>
    </>
  );
}

function vociLibere(s: ReturnType<typeof useStato>, presentiE: string[], presentiU: string[]) {
  const ord = [...s.categorie].filter((c) => c.attiva).sort((a, b) => a.ordine - b.ordine);
  const e = [...new Set(ord.filter((c) => c.tipo === 'entrata').map((c) => c.voceCashFlow || 'Altre entrate'))].filter((v) => !presentiE.includes(v));
  const u = [...new Set([...ord.filter((c) => c.tipo === 'spesa').map((c) => c.voceCashFlow || 'Altre spese'), 'Contributi Famiglia'])].filter((v) => !presentiU.includes(v));
  return { entrate: e, uscite: u };
}

function EditorPrevisione({ chiave, voce, attuale, chiudi }: { chiave: string; voce: string; attuale?: Previsione; chiudi: () => void }) {
  const [importo, setImporto] = useState(attuale?.importo ? String(attuale.importo).replace('.', ',') : '');
  const [nota, setNota] = useState(attuale?.nota ?? '');
  const [data, setData] = useState(attuale?.data ?? '');
  async function salva() {
    const v = Math.round((Number(importo.replace(/\./g, '').replace(',', '.')) || 0) * 100) / 100;
    await store.salvaPrevisioni([{ id: `${chiave}|${voce}`, periodo: chiave, voce, importo: v, ...(nota.trim() ? { nota: nota.trim() } : {}), ...(data ? { data } : {}) }]);
    toast(v ? 'Previsione salvata' : 'Previsione tolta');
    chiudi();
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0 12px' }}>
      <div className="due">
        <label className="campo">Importo previsto (€)<input inputMode="decimal" value={importo} onChange={(e) => setImporto(e.target.value)} autoFocus /></label>
        <label className="campo">Data (facoltativa)<input type="date" value={data} onChange={(e) => setData(e.target.value)} /></label>
      </div>
      <label className="campo">Nota: perché questo importo<input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Es. premio assicurazione casa" /></label>
      <div className="due">
        <button type="button" className="btn bordo" onClick={chiudi}>Annulla</button>
        <button type="button" className="btn pieno" onClick={salva}>Salva</button>
      </div>
    </div>
  );
}

function NuovaVoce({ chiave, voci, chiudi }: { chiave: string; voci: string[]; chiudi: () => void }) {
  const [voce, setVoce] = useState(voci[0] ?? '');
  return (
    <div style={{ padding: '8px 0' }}>
      <label className="campo">Voce
        <select value={voce} onChange={(e) => setVoce(e.target.value)}>{voci.map((v) => <option key={v} value={v}>{v}</option>)}</select>
      </label>
      {voce && <EditorPrevisione key={voce} chiave={chiave} voce={voce} chiudi={chiudi} />}
    </div>
  );
}

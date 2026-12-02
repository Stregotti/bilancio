import { useMemo, useState } from 'react';
import { store, useStato } from '../data/store';
import { cashFlow, chiavePeriodo, euro, oggi, periodoDi, spostaPeriodo, type RigaCashFlow } from '../data/calc';
import { Icona, toast } from '../ui/comuni';

// Cash Flow per periodo stipendio: previsto vs consuntivo per voce, cassa iniziale e finale.
export function CashFlowVista() {
  const s = useStato();
  const g = s.impostazioni.giornoInizioPeriodo;
  const [delta, setDelta] = useState(0);
  const [modifica, setModifica] = useState<string | null>(null);
  const p = spostaPeriodo(periodoDi(oggi(), g), delta, g);
  const cf = useMemo(() => cashFlow(p, s.movimenti, s.categorie, s.conti, s.previsioni, oggi()), [s.movimenti, s.categorie, s.conti, s.previsioni, p.inizio]);
  const chiave = chiavePeriodo(p);
  const futuro = p.inizio > oggi();

  async function salvaPrevisto(voce: string, valore: string) {
    const importo = Math.round((Number(valore.replace(/\./g, '').replace(',', '.')) || 0) * 100) / 100;
    await store.salvaPrevisioni([{ id: `${chiave}|${voce}`, periodo: chiave, voce, importo }]);
    setModifica(null);
  }

  async function copiaDa(tipo: 'previsto' | 'consuntivo') {
    const pp = spostaPeriodo(p, -1, g);
    const prec = cashFlow(pp, s.movimenti, s.categorie, s.conti, s.previsioni, oggi());
    const voci = [...prec.entrate, ...prec.uscite].filter((r) => r[tipo] !== 0);
    if (voci.length === 0) return toast('Il periodo precedente è vuoto');
    if (s.previsioni.some((x) => x.periodo === chiave) && !confirm('Sostituire la previsione di questo periodo?')) return;
    const vecchie = s.previsioni.filter((x) => x.periodo === chiave).map((x) => ({ ...x, importo: 0 }));
    await store.salvaPrevisioni([...vecchie, ...voci.map((r) => ({ id: `${chiave}|${r.voce}`, periodo: chiave, voce: r.voce, importo: Math.round(r[tipo]) }))]);
    toast('Previsione aggiornata');
  }

  const tabella = (titolo: string, righe: RigaCashFlow[], entrata: boolean) => (
    <section className="sezione" style={{ gap: 6 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr 1fr 0.9fr', gap: 6, fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4 }} className="muted">
        <span>{titolo}</span><span style={{ textAlign: 'right' }}>Previsto</span><span style={{ textAlign: 'right' }}>Effettivo</span><span style={{ textAlign: 'right' }}>Diff.</span>
      </div>
      <div className="scheda" style={{ padding: '2px 12px' }}>
        {righe.length === 0 && <div className="vuoto">Nessuna voce</div>}
        {righe.map((r) => {
          const d = entrata ? r.consuntivo - r.previsto : r.previsto - r.consuntivo;
          return (
            <div key={r.voce} style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr 1fr 0.9fr', gap: 6, fontSize: 13, padding: '8px 0', borderBottom: '1px solid var(--line-soft)', alignItems: 'center' }}>
              <span>{r.voce}</span>
              {modifica === r.voce ? (
                <input autoFocus inputMode="decimal" defaultValue={r.previsto || ''} aria-label={`Previsto ${r.voce}`}
                  onBlur={(e) => salvaPrevisto(r.voce, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                  style={{ width: '100%', height: 34, border: '1px solid var(--accent)', borderRadius: 8, padding: '0 6px', textAlign: 'right' }} />
              ) : (
                <button type="button" onClick={() => setModifica(r.voce)} className="num" style={{ background: 'none', border: 0, borderBottom: '1px dashed #C9C6BE', textAlign: 'right', padding: '6px 0', color: 'var(--muted)', minHeight: 32 }}>
                  {r.previsto ? euro(r.previsto) : '—'}
                </button>
              )}
              <span className="num" style={{ textAlign: 'right' }}>{euro(r.consuntivo)}</span>
              <span className={`num ${d > 0.5 ? 'ok-text' : d < -0.5 ? 'bad-text' : 'muted'}`} style={{ textAlign: 'right', fontWeight: 600 }}>
                {r.previsto && !futuro ? `${d >= 0 ? '+' : '−'}${Math.round(Math.abs(d)).toLocaleString('it-IT')}` : ''}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );

  const finaleP = cf.cassaIniziale !== null ? cf.cassaIniziale + cf.totali.entrateP - cf.totali.usciteP : null;
  const riga = (t: string, a: string, b: string, forte = false) => (
    <>
      <span style={{ fontWeight: forte ? 700 : 400 }}>{t}</span>
      <span className="num" style={{ textAlign: 'right', fontWeight: forte ? 700 : 400 }}>{a}</span>
      <span className="num" style={{ textAlign: 'right', fontWeight: forte ? 700 : 400, color: forte ? 'var(--accent)' : undefined }}>{b}</span>
    </>
  );
  const n = (x: number | null) => (x === null ? '—' : euro(x));

  return (
    <>
      <div className="scheda" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
        <button type="button" className="icona-btn" aria-label="Periodo precedente" onClick={() => setDelta(delta - 1)}><Icona nome="sx" size={18} /></button>
        <div style={{ textAlign: 'center' }}><b>Periodo di {p.etichetta.toLowerCase()}</b><div className="small muted">{p.intervallo} · inizio il {g} del mese</div></div>
        <button type="button" className="icona-btn" aria-label="Periodo successivo" onClick={() => setDelta(delta + 1)}><Icona nome="dx" size={18} /></button>
      </div>

      <section className="scheda pad">
        <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr', gap: '8px 6px', fontSize: 14 }}>
          <span /><span className="small muted" style={{ textAlign: 'right' }}>Previsto</span><span className="small muted" style={{ textAlign: 'right' }}>Effettivo</span>
          {riga(futuro ? 'Cassa di oggi' : 'Cassa iniziale', n(cf.cassaIniziale), futuro ? '—' : n(cf.cassaIniziale))}
          {riga('+ Entrate', euro(cf.totali.entrateP), euro(cf.totali.entrateC))}
          {riga('− Uscite', euro(cf.totali.usciteP), euro(cf.totali.usciteC))}
          {cf.altriMovimenti !== null && Math.abs(cf.altriMovimenti) >= 0.01 && riga('± Carte e giroconti', '', euroSegnato(cf.altriMovimenti))}
          {riga('Cassa finale', n(finaleP), n(cf.cassaFinale), true)}
        </div>
        {cf.cassaIniziale === null ? (
          <p className="small muted" style={{ margin: '10px 0 0' }}>La cassa è calcolata dai saldi di apertura (1° dicembre 2026) in poi; prima di allora trovi solo entrate e uscite.</p>
        ) : (
          <p className="small muted" style={{ margin: '10px 0 0' }}>{futuro ? 'Periodo non ancora iniziato: la previsione parte dalla cassa di oggi. ' : ''}Cassa = conti segnati "Nel Cash Flow" (Altro → Conti e carte). "Carte e giroconti": spese con carta non ancora addebitate, versamenti verso conti non liquidi e simili.</p>
        )}
      </section>

      {tabella('Entrate', cf.entrate, true)}
      {tabella('Uscite', cf.uscite, false)}
      <p className="small muted" style={{ margin: 0 }}>Tocca un importo previsto per modificarlo.</p>
      <div className="due">
        <button type="button" className="btn bordo" onClick={() => copiaDa('previsto')}>Copia previsto del periodo prima</button>
        <button type="button" className="btn bordo" onClick={() => copiaDa('consuntivo')}>Previsto = effettivo del periodo prima</button>
      </div>
    </>
  );
}

const euroSegnato = (x: number) => `${x > 0 ? '+' : ''}${euro(x)}`;

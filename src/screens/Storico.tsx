import { useMemo, useState } from 'react';
import { cifra } from '../data/privacy';
import { useStato } from '../data/store';
import { contoEconomico, euro, macroDiSpesa } from '../data/calc';

const n0 = (v: number) => cifra(`${v < 0 ? '−' : ''}${Math.round(Math.abs(v)).toLocaleString('it-IT')}`);
import type { Movimento } from '../data/types';

// Report Storico: entrate, spese e risparmio anno per anno, e l'andamento di ogni macro-categoria.
export function StoricoVista() {
  const s = useStato();
  const [macro, setMacro] = useState<string>('');
  const [aperto, setAperto] = useState<number | null>(null);

  const anni = useMemo(() => {
    const perAnno = new Map<number, Movimento[]>();
    for (const m of s.movimenti) {
      if (m.eliminato) continue;
      const a = Number(m.data.slice(0, 4));
      perAnno.set(a, [...(perAnno.get(a) ?? []), m]);
    }
    return [...perAnno.entries()].sort((a, b) => a[0] - b[0]).map(([anno, ms]) => ({ anno, ce: contoEconomico(ms, s.categorie, s.conti) }));
  }, [s.movimenti, s.categorie]);

  const macroList = macroDiSpesa(s.categorie).concat([...new Set(s.categorie.filter((c) => c.tipo === 'spesa' && !c.attiva).map((c) => c.macro))]).filter((v, i, a) => a.indexOf(v) === i);
  if (anni.length === 0) return <div className="scheda vuoto">Ancora nessun dato: importa lo storico da Altro → Dati.</div>;

  const valore = (x: (typeof anni)[number]) => (macro ? x.ce.perMacro.get(macro) ?? 0 : x.ce.spese);
  const max = Math.max(...anni.map((x) => (macro ? valore(x) : Math.max(x.ce.entrate, x.ce.spese))), 1);
  const H = 150;
  const annoCorrente = new Date().getFullYear();

  return (
    <>
      <div className="chips" role="group" aria-label="Cosa mostrare">
        <button type="button" className="chip" aria-pressed={macro === ''} onClick={() => setMacro('')}>Entrate e spese</button>
        {macroList.map((m) => <button key={m} type="button" className="chip" aria-pressed={macro === m} onClick={() => setMacro(m)}>{m}</button>)}
      </div>

      <section className="scheda" style={{ padding: '14px 10px 10px' }}>
        <div className="small muted" style={{ marginBottom: 8, fontSize: 13 }}>
          {macro ? `Spese "${macro}" per anno` : 'Entrate (chiaro) e spese personali (scuro) per anno'}
        </div>
        <div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: H, borderBottom: '1px solid #C9C6BE' }} role="img" aria-label="Grafico per anno">
            {anni.map((x) => (
              <div key={x.anno} style={{ flex: '1 1 0', minWidth: 0, display: 'flex', alignItems: 'flex-end', gap: 1, height: '100%' }} title={`${x.anno}: ${euro(valore(x))}`}>
                {!macro && <div style={{ flex: 1, height: `${(Math.max(0, x.ce.entrate) / max) * H}px`, background: '#9FC7C2', borderRadius: '2px 2px 0 0' }} />}
                <div style={{ flex: 1, height: `${(Math.max(0, valore(x)) / max) * H}px`, background: x.anno === annoCorrente ? 'var(--warn-fill)' : 'var(--accent)', borderRadius: '2px 2px 0 0' }} />
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
            {anni.map((x) => <div key={x.anno} style={{ flex: '1 1 0', minWidth: 0, textAlign: 'center', fontSize: 9, color: 'var(--muted)' }}>{String(x.anno).slice(2)}</div>)}
          </div>
        </div>
        {anni.some((x) => x.anno === annoCorrente) && <div className="small muted" style={{ marginTop: 6 }}>{annoCorrente}: anno in corso (in arancione)</div>}
      </section>

      <section className="sezione" style={{ gap: 6 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '0.7fr 1fr 1fr 1fr 0.6fr', gap: 4, fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase' }} className="muted">
          <span>Anno</span><span style={{ textAlign: 'right' }}>Entrate €</span><span style={{ textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{macro || 'Spese'} €</span><span style={{ textAlign: 'right' }}>Rispar. €</span><span style={{ textAlign: 'right' }}>%</span>
        </div>
        <div className="scheda" style={{ padding: '2px 10px' }}>
          {[...anni].reverse().map((x, i, arr) => {
            const prec = arr[i + 1];
            const tasso = x.ce.entrate >= 100 ? Math.round((x.ce.risparmio / x.ce.entrate) * 100) : null;
            const v = valore(x), vp = prec ? valore(prec) : 0;
            const varPct = prec && vp > 0 ? Math.round(((v - vp) / vp) * 100) : null;
            return (
              <div key={x.anno} style={{ borderBottom: '1px solid var(--line-soft)' }}>
                <button type="button" onClick={() => setAperto(aperto === x.anno ? null : x.anno)} aria-expanded={aperto === x.anno}
                  style={{ width: '100%', display: 'grid', gridTemplateColumns: '0.7fr 1fr 1fr 1fr 0.6fr', gap: 4, fontSize: 13, padding: '9px 0', background: 'none', border: 0, textAlign: 'left', alignItems: 'baseline' }}>
                  <b>{x.anno}</b>
                  <span className="num" style={{ textAlign: 'right' }}>{n0(x.ce.entrate)}</span>
                  <span className="num" style={{ textAlign: 'right' }}>
                    {n0(v)}
                    {varPct !== null && <span className={`small ${varPct > 0 ? 'bad-text' : 'ok-text'}`} style={{ display: 'block', fontSize: 10.5 }}>{varPct > 0 ? '+' : ''}{varPct}%</span>}
                  </span>
                  <span className={`num ${x.ce.risparmio < 0 ? 'bad-text' : ''}`} style={{ textAlign: 'right' }}>{n0(x.ce.risparmio)}</span>
                  <span className="num muted" style={{ textAlign: 'right' }}>{tasso !== null ? `${tasso}%` : ''}</span>
                </button>
                {aperto === x.anno && (
                  <div style={{ padding: '0 0 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {[...x.ce.perMacro.entries()].sort((a, b) => b[1] - a[1]).map(([m, val]) => (
                      <div key={m} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                        <span className="muted">{m}</span><span className="num">{euro(val)}</span>
                      </div>
                    ))}
                    {x.ce.contributiFamiglia > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}><span className="muted">Contributi Famiglia</span><span className="num">{euro(x.ce.contributiFamiglia)}</span></div>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="small muted">Risparmio = entrate − spese personali − contributi Famiglia. Tocca un anno per il dettaglio per macro-categoria.</div>
      </section>
    </>
  );
}

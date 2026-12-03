import { useMemo, useState, type CSSProperties } from 'react';
import { NoteCollegate, etichettaCollegamento, noteAttive } from './Note';
const chiaveMese = (anno: number, i: number) => `${anno}-${String(i + 1).padStart(2, '0')}`;
import { useStato } from '../data/store';
import {
  budgetVoce, contoEconomico, euro, giornoInizioPml, macroDiSpesa, nelPeriodo, oggi, periodo, periodoDi, statoBudget, MESI_BREVI,
} from '../data/calc';
import { Icona, Selettore, TestataChiara, classeStato, vai } from '../ui/comuni';
import { useContabilita } from '../data/store';
import { CashFlowVista } from './CashFlow';
import { StoricoVista } from './Storico';

type Vista = 'mese' | 'ytd' | 'anno';

export function Report({ cashFlow = false }: { cashFlow?: boolean }) {
  const s = useStato();
  const [scheda, setScheda] = useState<'ce' | 'cf' | 'storico'>(cashFlow ? 'cf' : 'ce');
  return (
    <>
      <TestataChiara titolo="Report">
        <div className="schede" role="tablist">
          <button type="button" role="tab" aria-selected={scheda === 'ce'} onClick={() => setScheda('ce')}>Conto Economico</button>
          <button type="button" role="tab" aria-selected={scheda === 'cf'} onClick={() => setScheda('cf')}>Cash Flow</button>
          <button type="button" role="tab" aria-selected={scheda === 'storico'} onClick={() => setScheda('storico')}>Storico</button>
        </div>
      </TestataChiara>
      <main className="pagina">
        {scheda === 'ce' && <ContoEconomicoVista />}
        {scheda === 'cf' && <CashFlowVista />}
        {scheda === 'storico' && <StoricoVista />}
      </main>
    </>
  );
}

function ContoEconomicoVista() {
  const s = useStato();
  const g = giornoInizioPml(s.impostazioni);
  const [vista, setVista] = useState<Vista>('mese');
  const [aperta, setAperta] = useState<string | null>(null);
  const corrente = periodoDi(oggi(), g);
  const anno = corrente.anno;

  const mesi = vista === 'mese' ? [corrente.mese] : vista === 'ytd' ? Array.from({ length: corrente.mese + 1 }, (_, i) => i) : Array.from({ length: 12 }, (_, i) => i);
  const intervallo = { inizio: periodo(anno, mesi[0], g).inizio, fine: periodo(anno, mesi[mesi.length - 1], g).fine };
  const ce = useMemo(() => contoEconomico(nelPeriodo(s.movimenti, intervallo), s.categorie), [s.movimenti, s.categorie, intervallo.inizio, intervallo.fine]);
  const titolo = vista === 'mese' ? `${corrente.etichetta} · ${corrente.intervallo}` : vista === 'ytd' ? `Gennaio – ${MESI_BREVI[corrente.mese]} ${anno}` : `Anno ${anno}`;

  const macro = macroDiSpesa(s.categorie).map((m) => {
    const speso = ce.perMacro.get(m) ?? 0;
    const budget = budgetVoce(s.budget, s.categorie, anno, 'macro', m, mesi);
    const subs = s.categorie.filter((c) => c.tipo === 'spesa' && c.macro === m).map((c) => ({
      id: c.id, nome: c.nome, speso: ce.perCategoria.get(c.id) ?? 0, budget: budgetVoce(s.budget, s.categorie, anno, 'sotto', c.id, mesi),
    })).filter((x) => x.speso !== 0 || x.budget !== null);
    return { m, speso, budget, subs };
  }).filter((x) => x.speso !== 0 || x.budget !== null);

  // Spese personali per mese dell'anno e budget mensile totale.
  const perMese = useMemo(() => Array.from({ length: 12 }, (_, i) => contoEconomico(nelPeriodo(s.movimenti, periodo(anno, i, g)), s.categorie).spese), [s.movimenti, s.categorie, anno, g]);
  const budgetMese = macroDiSpesa(s.categorie).reduce((t, m) => t + (budgetVoce(s.budget, s.categorie, anno, 'macro', m, [corrente.mese]) ?? 0), 0);
  const max = Math.max(...perMese, budgetMese, 1) * 1.1;

  const famiglia = useContabilita() === 'famiglia';
  const tasso = ce.entrate >= 100 ? Math.round((ce.risparmio / ce.entrate) * 100) : null;
  const chiaviMesi = new Set(mesi.map((i) => chiaveMese(anno, i)));
  const noteMesi = noteAttive(s).filter((n) => n.collegamento === 'periodo' && chiaviMesi.has(n.collegatoA ?? '')).sort((x, y) => (x.collegatoA ?? '').localeCompare(y.collegatoA ?? ''));
  const noteCat = new Map<string, string[]>();
  noteAttive(s).filter((n) => n.collegamento === 'categoria').forEach((n) => noteCat.set(n.collegatoA!, [...(noteCat.get(n.collegatoA!) ?? []), n.id]));
  const riga = (t: string, v: string, extra: CSSProperties = {}) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, ...extra }}><span>{t}</span><span className="num">{v}</span></div>
  );

  return (
    <>
      <Selettore etichetta="Periodo" valore={vista} onCambia={setVista} valori={[{ v: 'mese', t: 'Mese' }, { v: 'ytd', t: 'Da inizio anno' }, { v: 'anno', t: 'Anno' }]} />

      <section className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="small muted" style={{ fontSize: 13 }}>{titolo}</div>
        {riga('Entrate', `+${euro(ce.entrate)}`, { color: 'var(--ok)' })}
        {riga(famiglia ? 'Spese' : 'Spese personali', ce.spese ? `−${euro(ce.spese)}` : euro(0))}
        {!famiglia && riga('Contributi Famiglia', ce.contributiFamiglia ? `−${euro(ce.contributiFamiglia)}` : euro(0))}
        {ce.capitaleRimborsato > 0 && <div className="small muted" style={{ display: 'flex', justifyContent: 'space-between' }}><span>Quota capitale delle rate (riduce il debito, non è spesa)</span><span className="num">{euro(ce.capitaleRimborsato)}</span></div>}
        {ce.investitoPatrimonio > 0 && <div className="small muted" style={{ display: 'flex', justifyContent: 'space-between' }}><span>Investito nel patrimonio (es. acquisto casa)</span><span className="num">{euro(ce.investitoPatrimonio)}</span></div>}
        {riga(`${famiglia ? "Avanzo" : "Risparmio netto"}${tasso !== null ? ` · ${tasso}%` : ''}`, euro(ce.risparmio), { fontWeight: 700, fontSize: 16, borderTop: '1px solid var(--line)', paddingTop: 10, color: 'var(--accent)' })}
      </section>

      {vista === 'mese'
        ? <NoteCollegate collegamento="periodo" a={chiaveMese(anno, corrente.mese)} titolo="Note del mese" compatta />
        : noteMesi.length > 0 && (
          <section className="sezione" style={{ gap: 6 }}>
            <h2>Note dei mesi</h2>
            <div className="scheda">{noteMesi.map((n) => (
              <button type="button" key={n.id} className="riga" onClick={() => vai(`altro/nota-scheda?id=${n.id}`)} style={{ width: '100%', background: 'none', border: 0, textAlign: 'left' }}>
                <div className="corpo"><div className="titolo">{n.titolo || n.testo.split('\n')[0]}</div><div className="sotto">{etichettaCollegamento(n, s)}</div></div>
              </button>
            ))}</div>
          </section>
        )}

      <section className="sezione">
        <div className="sezione-titolo"><h2>Budget vs consuntivo</h2><span className="small muted">tocca per il dettaglio</span></div>
        <div className="scheda" style={{ padding: '4px 14px' }}>
          {macro.length === 0 && <div className="vuoto">Nessuna spesa né budget in questo intervallo.</div>}
          {macro.map(({ m, speso, budget, subs }) => {
            const b = budget ?? 0;
            const st = statoBudget(speso, b);
            const scala = Math.max(speso, b) * 1.08 || 1;
            const d = b - speso;
            return (
              <div key={m} style={{ borderBottom: '1px solid var(--line-soft)' }}>
                <button type="button" aria-expanded={aperta === m} onClick={() => setAperta(aperta === m ? null : m)} style={{ width: '100%', background: 'none', border: 0, padding: '12px 0', display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left' }}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: 14 }}>
                    <b style={{ fontWeight: 600 }}>{m}</b>
                    <b className={`num ${b > 0 ? `${classeStato(st)}-text` : 'muted'}`}>{b > 0 ? `${d >= 0 ? '+' : '−'}${euro(Math.abs(d))}` : 'senza budget'}</b>
                  </span>
                  <span className="barra con-segno" style={{ width: '100%', display: 'block' }}>
                    <i className={b > 0 ? `${classeStato(st)}-fill` : ''} style={{ width: `${(Math.max(speso, 0) / scala) * 100}%`, height: 10, background: b > 0 ? undefined : '#C9C6BE' }} />
                    {b > 0 && <span className="segno" style={{ left: `${(b / scala) * 100}%` }} />}
                  </span>
                  <span className="small muted num">{euro(speso)} speso{b > 0 ? ` · budget ${euro(b)} · ${Math.round((speso / b) * 100)}%` : ''}</span>
                </button>
                {aperta === m && (
                  <div style={{ padding: '0 0 12px 12px', display: 'flex', flexDirection: 'column', gap: 8, borderLeft: '2px solid var(--accent-soft)', marginBottom: 10 }}>
                    {subs.length === 0 && <div className="small muted">Nessun dettaglio.</div>}
                    {subs.map((x) => (
                      <div key={x.nome} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                        <span>{x.nome}{noteCat.has(x.id) && <button type="button" className="link" aria-label={`Note su ${x.nome}`} style={{ marginLeft: 6, verticalAlign: -3, color: 'var(--accent)' }} onClick={() => vai(noteCat.get(x.id)!.length === 1 ? `altro/nota-scheda?id=${noteCat.get(x.id)![0]}` : 'altro/nota')}><Icona nome="nota" size={15} /></button>}</span>
                        <span className="num"><span className="muted">{euro(x.speso)}{x.budget !== null ? ` / ${euro(x.budget)}` : ''}</span>{' '}
                          {x.budget ? <b className={`${classeStato(statoBudget(x.speso, x.budget))}-text`}>{Math.round((x.speso / x.budget) * 100)}%</b> : null}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <div style={{ display: 'flex', gap: 14, padding: '10px 0', fontSize: 11, flexWrap: 'wrap' }} className="muted">
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 2, height: 12, background: 'var(--ink)' }} />budget</span>
            <b className="ok-text">sotto 90%</b><b className="warn-text">90–100%</b><b className="bad-text">oltre budget</b>
          </div>
        </div>
      </section>

      <section className="sezione">
        <h2>{famiglia ? 'Spese' : 'Spese personali'} per mese, {anno}</h2>
        <div className="scheda" style={{ padding: '14px 12px 10px' }}>
          <div className="grafico" role="img" aria-label={`Spese personali per mese nel ${anno}`}>
            {budgetMese > 0 && <span className="linea-budget" style={{ bottom: `${(budgetMese / max) * 140}px` }} />}
            {perMese.map((v, i) => (
              <div key={i} title={`${MESI_BREVI[i]}: ${euro(v)}`} style={{ height: `${(Math.max(v, 0) / max) * 140}px`, background: i === corrente.mese ? 'var(--accent)' : budgetMese > 0 && v > budgetMese ? 'var(--bad-fill)' : '#9FC7C2' }} />
            ))}
          </div>
          <div className="assi">{MESI_BREVI.map((m) => <div key={m}>{m.charAt(0).toUpperCase()}</div>)}</div>
          {budgetMese > 0 && <div className="small muted" style={{ marginTop: 8 }}>Linea tratteggiata: budget mensile {euro(budgetMese)}</div>}
        </div>
      </section>
    </>
  );
}

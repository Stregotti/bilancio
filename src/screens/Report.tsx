import { useMemo, useState, type CSSProperties } from 'react';
import { NoteCollegate, etichettaCollegamento, noteAttive } from './Note';
const chiaveMese = (anno: number, i: number) => `${anno}-${String(i + 1).padStart(2, '0')}`;
import { useStato } from '../data/store';
import {
  budgetVoce, contoEconomico, contributiPersonali, contributiRicevuti, euro, giornoInizioPml, macroDiSpesa, nelPeriodo, oggi, periodo, periodoDi, spostaPeriodo, statoBudget, MESI_BREVI,
} from '../data/calc';
import { BarraBudget, Icona, Info, Selettore, TestataChiara, classeStato, vai } from '../ui/comuni';
import { useContabilita } from '../data/store';
import { CashFlowVista } from './CashFlow';
import { StoricoVista } from './Storico';
import { ComposizionePatrimonio } from './Patrimonio';
import { RunRateVista } from './RunRate';

type Vista = 'mese' | 'ytd' | 'anno';

// ---------- Bilancio (conto economico del periodo) ----------
export function Bilancio() {
  return (
    <>
      <TestataChiara titolo="Bilancio" />
      <main className="pagina"><ContoEconomicoVista parte="bilancio" /></main>
    </>
  );
}

// ---------- Budget e Cash Flow ----------
export function BudgetCashFlow({ cashFlow = false }: { cashFlow?: boolean }) {
  const [scheda, setScheda] = useState<'budget' | 'cf'>(cashFlow ? 'cf' : 'budget');
  return (
    <>
      <TestataChiara titolo="Budget e Cash Flow">
        <div className="schede" role="tablist">
          <button type="button" role="tab" aria-selected={scheda === 'budget'} onClick={() => setScheda('budget')}>Budget</button>
          <button type="button" role="tab" aria-selected={scheda === 'cf'} onClick={() => setScheda('cf')}>Cash flow</button>
        </div>
      </TestataChiara>
      <main className="pagina">
        {scheda === 'budget' ? <><ContoEconomicoVista parte="budget" /><RunRateVista /></> : <CashFlowVista />}
      </main>
    </>
  );
}

// ---------- Report: solo grafici ----------
export function Report() {
  const [scheda, setScheda] = useState<'anno' | 'storico' | 'patrimonio'>('anno');
  return (
    <>
      <TestataChiara titolo="Report">
        <div className="schede" role="tablist">
          <button type="button" role="tab" aria-selected={scheda === 'anno'} onClick={() => setScheda('anno')}>Anno</button>
          <button type="button" role="tab" aria-selected={scheda === 'storico'} onClick={() => setScheda('storico')}>Storico</button>
          <button type="button" role="tab" aria-selected={scheda === 'patrimonio'} onClick={() => setScheda('patrimonio')}>Patrimonio</button>
        </div>
      </TestataChiara>
      <main className="pagina">
        {scheda === 'anno' && <AndamentoAnno />}
        {scheda === 'storico' && <StoricoVista />}
        {scheda === 'patrimonio' && <ComposizionePatrimonio />}
      </main>
    </>
  );
}

/** Spese mese per mese dell'anno in corso, con la linea del budget mensile, e risparmio cumulato. */
function AndamentoAnno() {
  const s = useStato();
  const g = giornoInizioPml(s.impostazioni);
  const oggiP = periodoDi(oggi(), g);
  // Nei primi due mesi dell'anno si parte dall'anno appena chiuso, per fare i conti; le frecce cambiano anno.
  const [anno, setAnno] = useState(oggiP.mese <= 1 ? oggiP.anno - 1 : oggiP.anno);
  const inCorso = anno === oggiP.anno;
  const corrente = inCorso ? oggiP : { ...oggiP, mese: anno < oggiP.anno ? 11 : -1 };
  const famiglia = useContabilita() === 'famiglia';
  const perMese = useMemo(() => Array.from({ length: 12 }, (_, i) => contoEconomico(nelPeriodo(s.movimenti, periodo(anno, i, g)), s.categorie, s.conti)), [s.movimenti, s.categorie, anno, g]);
  const budgetMese = macroDiSpesa(s.categorie).reduce((t, m) => t + (budgetVoce(s.budget, s.categorie, anno, 'macro', m, [corrente.mese]) ?? 0), 0);
  const spese = perMese.map((c) => c.spese);
  const max = Math.max(...spese, budgetMese, 1) * 1.1;
  let cum = 0;
  const cumulato = perMese.map((c, i) => (i <= corrente.mese ? (cum += c.risparmio) : null));
  const maxCum = Math.max(...cumulato.map((v) => Math.abs(v ?? 0)), 1) * 1.1;
  return (
    <>
      <NavAnno anno={anno} onCambia={setAnno} massimo={oggiP.anno} />
      <RiepilogoAnno anno={anno} perMese={perMese} fino={corrente.mese} />
      <section className="sezione">
        <h2>{famiglia ? 'Spese' : 'Spese personali'} per mese, {anno}</h2>
        <div className="scheda" style={{ padding: '14px 12px 10px' }}>
          <div className="grafico" role="img" aria-label={`Spese per mese nel ${anno}`}>
            {budgetMese > 0 && <span className="linea-budget" style={{ bottom: `${(budgetMese / max) * 140}px` }} />}
            {spese.map((v, i) => (
              <div key={i} title={`${MESI_BREVI[i]}: ${euro(v)}`} style={{ height: `${(Math.max(v, 0) / max) * 140}px`, background: inCorso && i === corrente.mese ? 'var(--accent)' : budgetMese > 0 && v > budgetMese ? 'var(--bad-fill)' : '#9FC7C2' }} />
            ))}
          </div>
          <div className="assi">{MESI_BREVI.map((m) => <div key={m}>{m.charAt(0).toUpperCase()}</div>)}</div>
          {budgetMese > 0 && <div className="small muted" style={{ marginTop: 8 }}>Linea tratteggiata: budget mensile {euro(budgetMese)}</div>}
        </div>
      </section>
      <section className="sezione">
        <h2>{famiglia ? 'Avanzo' : 'Risparmio'} cumulato, {anno}</h2>
        <div className="scheda" style={{ padding: '14px 12px 10px' }}>
          <div className="grafico" role="img" aria-label={`Risparmio cumulato nel ${anno}`}>
            {cumulato.map((v, i) => (
              <div key={i} title={v === null ? MESI_BREVI[i] : `${MESI_BREVI[i]}: ${euro(v)}`} style={{ height: `${(Math.abs(v ?? 0) / maxCum) * 140}px`, background: v === null ? 'transparent' : v < 0 ? 'var(--bad-fill)' : 'var(--ok)' }} />
            ))}
          </div>
          <div className="assi">{MESI_BREVI.map((m) => <div key={m}>{m.charAt(0).toUpperCase()}</div>)}</div>
          <div className="small muted" style={{ marginTop: 8 }}>{inCorso ? 'Ad oggi' : `Totale ${anno}`}: <b className="num">{euro(cumulato[Math.max(corrente.mese, 0)] ?? 0)}</b></div>
        </div>
      </section>
    </>
  );
}

/** Frecce per scorrere gli anni (fino all'anno in corso). */
function NavAnno({ anno, onCambia, massimo }: { anno: number; onCambia: (a: number) => void; massimo: number }) {
  return (
    <div className="scheda" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
      <button type="button" className="icona-btn" aria-label="Anno precedente" onClick={() => onCambia(anno - 1)}><Icona nome="sx" size={18} /></button>
      <b style={{ fontSize: 16 }}>{anno}{anno === massimo ? ' (in corso)' : ''}</b>
      <button type="button" className="icona-btn" aria-label="Anno successivo" disabled={anno >= massimo} onClick={() => onCambia(anno + 1)} style={{ opacity: anno >= massimo ? 0.3 : 1 }}><Icona nome="dx" size={18} /></button>
    </div>
  );
}

/** Riepilogo dell'anno: entrate, spese, risparmio, tasso; per un anno in corso fino a oggi. */
function RiepilogoAnno({ anno, perMese, fino }: { anno: number; perMese: ReturnType<typeof contoEconomico>[]; fino: number }) {
  const famiglia = useContabilita() === 'famiglia';
  const mesi = perMese.slice(0, fino < 0 ? 0 : fino + 1);
  const t = mesi.reduce((a, c) => ({ entrate: a.entrate + c.entrate + c.contributiStraordinari, spese: a.spese + c.spese, contributi: a.contributi + c.contributiFamiglia, risparmio: a.risparmio + c.risparmio }), { entrate: 0, spese: 0, contributi: 0, risparmio: 0 });
  const tasso = t.entrate >= 100 ? Math.round((t.risparmio / t.entrate) * 100) : null;
  const riga = (n: string, v: string, forte = false) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 16, fontSize: forte ? 16 : 14, fontWeight: forte ? 700 : undefined }}><span>{n}</span><span className="num" style={{ whiteSpace: 'nowrap' }}>{v}</span></div>
  );
  return (
    <section className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div className="small muted">Riepilogo {anno}{fino < 11 ? ` · gennaio – ${MESI_BREVI[Math.max(fino, 0)]}` : ''}</div>
      {riga(famiglia ? 'Entrate e contributi' : 'Entrate', euro(t.entrate))}
      {riga(famiglia ? 'Spese' : 'Spese personali', euro(t.spese))}
      {!famiglia && riga('Contributi Famiglia', euro(t.contributi))}
      {riga(`${famiglia ? 'Avanzo' : 'Risparmio'}${tasso !== null ? ` · ${tasso}%` : ''}`, euro(t.risparmio), true)}
      {mesi.length > 0 && riga('Media spese al mese', euro(t.spese / mesi.length))}
    </section>
  );
}

function ContoEconomicoVista({ parte }: { parte: 'bilancio' | 'budget' }) {
  const s = useStato();
  const g = giornoInizioPml(s.impostazioni);
  const [vista, setVista] = useState<Vista>('mese');
  const [aperta, setAperta] = useState<string | null>(null);
  // Periodo di riferimento: le frecce spostano di un mese (vista Mese) o di un anno (Da inizio anno / Anno).
  const [delta, setDelta] = useState(0);
  const oggiP = periodoDi(oggi(), g);
  const corrente = spostaPeriodo(oggiP, delta, g);
  const anno = corrente.anno;
  const passo = vista === 'mese' ? 1 : 12;

  const mesi = vista === 'mese' ? [corrente.mese] : vista === 'ytd' ? Array.from({ length: corrente.mese + 1 }, (_, i) => i) : Array.from({ length: 12 }, (_, i) => i);
  const intervallo = { inizio: periodo(anno, mesi[0], g).inizio, fine: periodo(anno, mesi[mesi.length - 1], g).fine };
  const ce = useMemo(() => contoEconomico(nelPeriodo(s.movimenti, intervallo), s.categorie, s.conti), [s.movimenti, s.categorie, intervallo.inizio, intervallo.fine]);
  const titolo = vista === 'mese' ? `${corrente.etichetta} · ${corrente.intervallo}` : vista === 'ytd' ? `Gennaio – ${MESI_BREVI[corrente.mese]} ${anno}` : `Anno ${anno}`;

  const macro = macroDiSpesa(s.categorie).map((m) => {
    const speso = ce.perMacro.get(m) ?? 0;
    const budget = budgetVoce(s.budget, s.categorie, anno, 'macro', m, mesi);
    const subs = s.categorie.filter((c) => c.tipo === 'spesa' && c.macro === m).map((c) => ({
      id: c.id, nome: c.nome, speso: ce.perCategoria.get(c.id) ?? 0, budget: budgetVoce(s.budget, s.categorie, anno, 'sotto', c.id, mesi),
    })).filter((x) => x.speso !== 0 || x.budget !== null);
    return { m, speso, budget, subs };
  }).filter((x) => x.speso !== 0 || x.budget !== null);

  const conBudget = parte === 'budget';
  const budgetTot = macro.reduce((t, x) => t + (x.budget ?? 0), 0);
  const entrateCat = s.categorie.filter((c) => c.tipo === 'entrata').map((c) => ({ id: c.id, nome: c.nome, v: ce.perCategoria.get(c.id) ?? 0 })).filter((x) => x.v !== 0).sort((a, b) => b.v - a.v);
  const maxSpesa = Math.max(...macro.map((x) => x.speso), 1);

  const famiglia = useContabilita() === 'famiglia';
  const base = ce.entrate + ce.contributiStraordinari;
  const tasso = base >= 100 ? Math.round((ce.risparmio / base) * 100) : null;
  const movI = useMemo(() => nelPeriodo(s.movimenti, intervallo), [s.movimenti, intervallo.inizio, intervallo.fine]);
  const cp = useMemo(() => contributiPersonali(movI), [movI]);
  const cr = useMemo(() => contributiRicevuti(movI, s.conti), [movI, s.conti]);
  const chiaviMesi = new Set(mesi.map((i) => chiaveMese(anno, i)));
  const noteMesi = noteAttive(s).filter((n) => n.collegamento === 'periodo' && chiaviMesi.has(n.collegatoA ?? '')).sort((x, y) => (x.collegatoA ?? '').localeCompare(y.collegatoA ?? ''));
  const noteCat = new Map<string, string[]>();
  noteAttive(s).filter((n) => n.collegamento === 'categoria').forEach((n) => noteCat.set(n.collegatoA!, [...(noteCat.get(n.collegatoA!) ?? []), n.id]));
  // Righe del conto economico: etichetta a sinistra, cifra in colonna a destra (mai sovrapposte).
  const riga = (t: string, v: string, extra: CSSProperties = {}) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 16, alignItems: 'baseline', fontSize: 14, ...extra }}>
      <span>{t}</span><span className="num" style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>{v}</span>
    </div>
  );
  // Dettaglio di una riga: rientrato, più piccolo, con la cifra nella stessa colonna.
  const sotto = (t: string, v: string) => (
    <div className="small muted" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 16, alignItems: 'baseline', marginTop: -4, paddingLeft: 12, borderLeft: '2px solid var(--line)', lineHeight: 1.35 }}>
      <span>{t}</span><span className="num" style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>{v}</span>
    </div>
  );

  return (
    <>
      <Selettore etichetta="Periodo" valore={vista} onCambia={setVista} valori={[{ v: 'mese', t: 'Mese' }, { v: 'ytd', t: 'Da inizio anno' }, { v: 'anno', t: 'Anno' }]} />
      <div className="scheda" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
        <button type="button" className="icona-btn" aria-label={vista === 'mese' ? 'Mese precedente' : 'Anno precedente'} onClick={() => setDelta(delta - passo)}><Icona nome="sx" size={18} /></button>
        <div style={{ textAlign: 'center' }}><b>{vista === 'mese' ? corrente.etichetta : anno}</b>{delta !== 0 && <div><button type="button" className="link small" style={{ minHeight: 28 }} onClick={() => setDelta(0)}>torna a oggi</button></div>}</div>
        <button type="button" className="icona-btn" aria-label={vista === 'mese' ? 'Mese successivo' : 'Anno successivo'} disabled={delta + passo > 0} onClick={() => setDelta(delta + passo)} style={{ opacity: delta + passo > 0 ? 0.3 : 1 }}><Icona nome="dx" size={18} /></button>
      </div>
      {oggiP.mese <= 1 && delta === 0 && (
        <button type="button" className="btn bordo" onClick={() => { setVista('anno'); setDelta(-12); }}>Vedi il {oggiP.anno - 1} completo</button>
      )}

      {conBudget ? (
        <section className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="small muted" style={{ fontSize: 13 }}>{titolo}</div>
          <div className="num" style={{ fontFamily: "'Space Grotesk', Inter, sans-serif", fontSize: 28, fontWeight: 700 }}>
            {euro(ce.spese)}{budgetTot > 0 && <span className="muted" style={{ fontFamily: 'Inter, sans-serif', fontSize: 14, fontWeight: 500 }}> / {euro(budgetTot)}</span>}
          </div>
          {budgetTot > 0
            ? <><BarraBudget speso={ce.spese} budget={budgetTot} stato={statoBudget(ce.spese, budgetTot)} /><div className="small muted num">{Math.round((ce.spese / budgetTot) * 100)}% del budget · {budgetTot - ce.spese >= 0 ? `restano ${euro(budgetTot - ce.spese)}` : `sforato di ${euro(ce.spese - budgetTot)}`}</div></>
            : <div className="small muted">Nessun budget per questo periodo.</div>}
          <button type="button" className="link" style={{ alignSelf: 'flex-start', minHeight: 44 }} onClick={() => vai('altro/budget')}>Modifica il budget</button>
        </section>
      ) : (
      <section className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="small muted" style={{ fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>{titolo}<Info a="bilancio/voci" piccola etichetta="Istruzioni: contributi Famiglia e risparmio netto" /></div>
        {riga('Entrate', `+${euro(ce.entrate)}`, { color: 'var(--ok)' })}
        {famiglia && ce.entrate > 0 && sotto('di cui contributi dai vostri conti', euro(cr.ordinari))}
        {famiglia && Math.abs(cr.altreEntrate) >= 0.01 && sotto('di cui altre entrate', euro(cr.altreEntrate))}
        {famiglia && Math.abs(ce.contributiStraordinari) >= 0.01 && riga('Pagate da voi (straordinari)', `+${euro(ce.contributiStraordinari)}`, { color: 'var(--ok)' })}
        {riga(famiglia ? 'Spese' : 'Spese personali', ce.spese ? `−${euro(ce.spese)}` : euro(0))}
        {ce.capitaleRimborsato > 0 && sotto('di cui quota capitale delle rate', euro(ce.capitaleRimborsato))}
        {!famiglia && riga('Contributi Famiglia', ce.contributiFamiglia ? `−${euro(ce.contributiFamiglia)}` : euro(0))}
        {!famiglia && Math.abs(ce.contributiFamiglia) >= 0.01 && <>{sotto('ordinari', euro(cp.ordinari))}{sotto('straordinari', euro(cp.straordinari))}</>}
        {ce.investitoPatrimonio > 0 && riga('Investito nel patrimonio (fuori dalle spese)', euro(ce.investitoPatrimonio), { color: 'var(--muted)' })}
        {riga(`${famiglia ? 'Avanzo' : 'Risparmio netto'}${tasso !== null ? ` · ${tasso}%` : ''}`, euro(ce.risparmio), { fontWeight: 700, fontSize: 16, borderTop: '1px solid var(--line)', paddingTop: 10, color: 'var(--accent)' })}
        {ce.capitaleRimborsato > 0 && sotto('compreso il capitale rimborsato', euro(ce.risparmio + ce.capitaleRimborsato))}
        {ce.capitaleRimborsato > 0 && <div className="small muted" style={{ marginTop: 2 }}>La quota capitale delle rate riduce il debito: è nelle spese, ma non è persa.</div>}
      </section>
      )}

      {conBudget ? null : vista === 'mese'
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
        <div className="sezione-titolo"><h2 style={{ display: 'flex', alignItems: 'center' }}>{conBudget ? 'Budget vs consuntivo' : 'Spese per categoria'}<Info a={conBudget ? 'budget/budget' : 'bilancio/nonspesa'} piccola /></h2><span className="small muted">tocca per il dettaglio</span></div>
        <div className="scheda" style={{ padding: '4px 14px' }}>
          {macro.length === 0 && <div className="vuoto">Nessuna spesa né budget in questo intervallo.</div>}
          {macro.map(({ m, speso, budget, subs }) => {
            const b = conBudget ? budget ?? 0 : 0;
            const st = statoBudget(speso, b);
            const scala = conBudget ? Math.max(speso, b) * 1.08 || 1 : maxSpesa;
            const d = b - speso;
            return (
              <div key={m} style={{ borderBottom: '1px solid var(--line-soft)' }}>
                <button type="button" aria-expanded={aperta === m} onClick={() => setAperta(aperta === m ? null : m)} style={{ width: '100%', background: 'none', border: 0, padding: '12px 0', display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left' }}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: 14 }}>
                    <b style={{ fontWeight: 600 }}>{m}</b>
                    <b className={`num ${b > 0 ? `${classeStato(st)}-text` : 'muted'}`}>{!conBudget ? euro(speso) : b > 0 ? `${d >= 0 ? '+' : '−'}${euro(Math.abs(d))}` : 'senza budget'}</b>
                  </span>
                  <span className="barra con-segno" style={{ width: '100%', display: 'block' }}>
                    <i className={b > 0 ? `${classeStato(st)}-fill` : ''} style={{ width: `${(Math.max(speso, 0) / scala) * 100}%`, height: 10, background: b > 0 ? undefined : conBudget ? '#C9C6BE' : 'var(--accent)' }} />
                    {b > 0 && <span className="segno" style={{ left: `${(b / scala) * 100}%` }} />}
                  </span>
                  <span className="small muted num">{conBudget ? `${euro(speso)} speso${b > 0 ? ` · budget ${euro(b)} · ${Math.round((speso / b) * 100)}%` : ''}` : `${ce.spese > 0 ? Math.round((speso / ce.spese) * 100) : 0}% delle spese`}</span>
                </button>
                {aperta === m && (
                  <div style={{ padding: '0 0 12px 12px', display: 'flex', flexDirection: 'column', gap: 8, borderLeft: '2px solid var(--accent-soft)', marginBottom: 10 }}>
                    {subs.length === 0 && <div className="small muted">Nessun dettaglio.</div>}
                    {conBudget && <button type="button" className="link small" style={{ alignSelf: 'flex-start', minHeight: 36 }} onClick={() => vai(`altro/budget?anno=${anno}&voce=${encodeURIComponent(`macro|${m}`)}`)}>Modifica il budget di {m}</button>}
                    {subs.map((x) => (
                      <div key={x.nome} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                        <span>{x.nome}{noteCat.has(x.id) && <button type="button" className="link" aria-label={`Note su ${x.nome}`} style={{ marginLeft: 6, verticalAlign: -3, color: 'var(--accent)' }} onClick={() => vai(noteCat.get(x.id)!.length === 1 ? `altro/nota-scheda?id=${noteCat.get(x.id)![0]}` : 'altro/nota')}><Icona nome="nota" size={15} /></button>}</span>
                        <span className="num"><span className="muted">{euro(x.speso)}{conBudget && x.budget !== null ? ` / ${euro(x.budget)}` : ''}</span>{' '}
                          {conBudget && x.budget ? <b className={`${classeStato(statoBudget(x.speso, x.budget))}-text`}>{Math.round((x.speso / x.budget) * 100)}%</b> : null}
                          {conBudget && <button type="button" className="link" style={{ marginLeft: 6, minHeight: 32 }} aria-label={`Modifica il budget di ${x.nome}`} onClick={() => vai(`altro/budget?anno=${anno}&voce=${encodeURIComponent(`sotto|${x.id}`)}`)}>modifica</button>}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {conBudget && <div style={{ display: 'flex', gap: 14, padding: '10px 0', fontSize: 11, flexWrap: 'wrap' }} className="muted">
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 2, height: 12, background: 'var(--ink)' }} />budget</span>
            <b className="ok-text">sotto 90%</b><b className="warn-text">90–100%</b><b className="bad-text">oltre budget</b>
          </div>}
        </div>
      </section>

      {!conBudget && entrateCat.length > 0 && (
        <section className="sezione">
          <h2>Entrate per categoria</h2>
          <div className="scheda" style={{ padding: '4px 14px' }}>
            {entrateCat.map((x) => (
              <div key={x.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, padding: '10px 0', borderBottom: '1px solid var(--line-soft)' }}><span>{x.nome}</span><span className="num">{euro(x.v)}</span></div>
            ))}
          </div>
        </section>
      )}

    </>
  );
}

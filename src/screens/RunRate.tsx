import { Info } from '../ui/comuni';
import { useMemo, useState } from 'react';
import { store, useStato } from '../data/store';
import { arrotondaProposta, budgetVoce, euro, giornoInizioPml, idBudget, macroDiSpesa, oggi, periodoDi, runRate } from '../data/calc';
import type { Budget } from '../data/types';
import { Icona, toast } from '../ui/comuni';

const TUTTI = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MESI_LUNGHI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

interface Proposta { id: string; livello: 'macro' | 'sotto'; chiave: string; nome: string; macro: string; media: number; attuale: number; proposto: number }

/** Run rate: spesa media mensile degli ultimi 12 mesi per macro e sottocategoria, confrontata col budget medio mensile. */
export function RunRateVista() {
  const s = useStato();
  const g = giornoInizioPml(s.impostazioni);
  const corrente = periodoDi(oggi(), g);
  const anno = corrente.anno;
  const rr = useMemo(() => runRate(s.movimenti, s.categorie, s.conti, oggi(), g), [s.movimenti, s.categorie, s.conti, g]);
  const [aperta, setAperta] = useState<string | null>(null);
  const [proponi, setProponi] = useState(false);

  const macro = macroDiSpesa(s.categorie);
  const bMedio = (livello: 'macro' | 'sotto', chiave: string, a = anno) => (budgetVoce(s.budget, s.categorie, a, livello, chiave, TUTTI) ?? 0) / 12;
  const righe = macro.map((m) => ({ m, media: rr.perMacro.get(m) ?? 0, budget: bMedio('macro', m) })).filter((x) => x.media > 0 || x.budget > 0);
  const totMedia = rr.spese;
  const totBudget = righe.reduce((t, x) => t + x.budget, 0);

  if (rr.mesi === 0) return null;

  const scarto = (media: number, budget: number) => {
    if (budget <= 0) return media > 0 ? <b className="small bad-text">senza budget</b> : null;
    const p = Math.round(((media - budget) / budget) * 100);
    const cls = p > 10 ? 'bad-text' : p < -10 ? 'ok-text' : 'muted';
    return <b className={`small num ${cls}`}>{p > 0 ? '+' : p < 0 ? '−' : ''}{Math.abs(p)}%</b>;
  };
  const griglia = { display: 'grid', gridTemplateColumns: '1.7fr 1fr 1fr 0.8fr', gap: 6, alignItems: 'center' } as const;

  return (
    <section className="sezione" style={{ gap: 6 }}>
      <div className="sezione-titolo"><h2 style={{ display: 'flex', alignItems: 'center' }}>Run rate<Info a="budget/runrate" piccola /></h2><span className="small muted">{rr.mesi === 1 ? "media dell'ultimo mese" : `media degli ultimi ${rr.mesi} mesi`}</span></div>
      <div style={{ ...griglia, fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4 }} className="muted">
        <span>Spese al mese</span><span style={{ textAlign: 'right' }}>Media</span><span style={{ textAlign: 'right' }}>Budget</span><span style={{ textAlign: 'right' }}>Scarto</span>
      </div>
      <div className="scheda" style={{ padding: '2px 12px' }}>
        {righe.map(({ m, media, budget }) => {
          const subs = s.categorie.filter((c) => c.tipo === 'spesa' && c.macro === m && c.attiva)
            .map((c) => ({ c, media: rr.perCategoria.get(c.id) ?? 0, budget: bMedio('sotto', c.id) }))
            .filter((x) => x.media > 0 || x.budget > 0);
          return (
            <div key={m} style={{ borderBottom: '1px solid var(--line-soft)' }}>
              <button type="button" aria-expanded={aperta === m} onClick={() => setAperta(aperta === m ? null : m)}
                style={{ ...griglia, width: '100%', fontSize: 14, padding: '10px 0', background: 'none', border: 0, textAlign: 'left', minHeight: 44 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                  <span className="muted" style={{ display: 'flex', transform: aperta === m ? 'rotate(90deg)' : undefined }}><Icona nome="dx" size={14} /></span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m}</span>
                </span>
                <b className="num" style={{ textAlign: 'right' }}>{euro(media)}</b>
                <span className="num muted" style={{ textAlign: 'right' }}>{budget > 0 ? euro(budget) : '—'}</span>
                <span style={{ textAlign: 'right' }}>{scarto(media, budget)}</span>
              </button>
              {aperta === m && subs.map((x) => (
                <div key={x.c.id} style={{ ...griglia, fontSize: 13, padding: '7px 0 7px 18px', borderTop: '1px solid var(--line-soft)' }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.c.nome}</span>
                  <span className="num" style={{ textAlign: 'right' }}>{euro(x.media)}</span>
                  <span className="num muted" style={{ textAlign: 'right' }}>{x.budget > 0 ? euro(x.budget) : '—'}</span>
                  <span style={{ textAlign: 'right' }}>{scarto(x.media, x.budget)}</span>
                </div>
              ))}
            </div>
          );
        })}
        <div style={{ ...griglia, fontSize: 14, padding: '10px 0', fontWeight: 700 }}>
          <span>Totale</span><span className="num" style={{ textAlign: 'right' }}>{euro(totMedia)}</span>
          <span className="num muted" style={{ textAlign: 'right' }}>{totBudget > 0 ? euro(totBudget) : '—'}</span>
          <span style={{ textAlign: 'right' }}>{scarto(totMedia, totBudget)}</span>
        </div>
      </div>
      {rr.mesi < 6 && <div className="avviso-famiglia small">Solo {rr.mesi === 1 ? '1 mese chiuso' : `${rr.mesi} mesi chiusi`} di movimenti: le medie sono ancora poco affidabili.</div>}
      <p className="small muted" style={{ margin: 0 }}>La media comprende anche le spese annuali o occasionali, spalmate sui 12 mesi. Il budget è la media mensile del budget {anno}.</p>
      {!proponi
        ? <button type="button" className="btn bordo" onClick={() => setProponi(true)}>Proponi un budget dalle medie</button>
        : <ProposteBudget rr={rr} chiudi={() => setProponi(false)} />}
    </section>
  );
}

function ProposteBudget({ rr, chiudi }: { rr: ReturnType<typeof runRate>; chiudi: () => void }) {
  const s = useStato();
  const g = giornoInizioPml(s.impostazioni);
  const corrente = periodoDi(oggi(), g);
  const [target, setTarget] = useState<'resto' | 'prossimo'>(corrente.mese >= 9 ? 'prossimo' : 'resto');
  const annoT = target === 'resto' ? corrente.anno : corrente.anno + 1;
  const daMese = target === 'resto' ? corrente.mese : 0;
  const esisteT = s.budget.some((b) => b.anno === annoT && b.mensile.some((v) => v > 0));
  // Struttura di riferimento: il budget dell'anno di destinazione o, se non c'è ancora, quello in corso.
  const annoRif = esisteT ? annoT : corrente.anno;
  const proprio = (livello: 'macro' | 'sotto', chiave: string) => s.budget.find((b) => b.id === idBudget(annoRif, livello, chiave) && b.mensile.some((v) => v > 0));
  const medio = (b?: Budget) => (b ? b.mensile.reduce((t, v) => t + v, 0) / 12 : 0);

  const proposte = useMemo(() => {
    const out: Proposta[] = [];
    const conta = (media: number, attuale: number) => (attuale <= 0 ? media >= 5 : Math.abs(media - attuale) >= 5 && Math.abs(media - attuale) / attuale > 0.1);
    for (const m of macroDiSpesa(s.categorie)) {
      const bm = proprio('macro', m);
      if (bm) {
        const media = rr.perMacro.get(m) ?? 0;
        const attuale = medio(bm);
        if (conta(media, attuale)) out.push({ id: `macro|${m}`, livello: 'macro', chiave: m, nome: m, macro: m, media, attuale, proposto: arrotondaProposta(media) });
        continue;
      }
      for (const c of s.categorie.filter((x) => x.tipo === 'spesa' && x.attiva && x.macro === m)) {
        const media = rr.perCategoria.get(c.id) ?? 0;
        const attuale = medio(proprio('sotto', c.id));
        if (conta(media, attuale)) out.push({ id: `sotto|${c.id}`, livello: 'sotto', chiave: c.id, nome: c.nome, macro: m, media, attuale, proposto: arrotondaProposta(media) });
      }
    }
    return out;
  }, [rr, s.budget, s.categorie, annoRif]);

  // Voci senza spese nei 12 mesi: proposte a zero, quindi non selezionate finché non le scegli tu.
  const [scelti, setScelti] = useState<Set<string>>(new Set());
  const [esclusi, setEsclusi] = useState<Set<string>>(new Set());
  const attiva = (p: Proposta) => (p.proposto > 0 ? !esclusi.has(p.id) : scelti.has(p.id));
  const cambia = (p: Proposta, on: boolean) => {
    if (p.proposto > 0) { const n = new Set(esclusi); on ? n.delete(p.id) : n.add(p.id); setEsclusi(n); }
    else { const n = new Set(scelti); on ? n.add(p.id) : n.delete(p.id); setScelti(n); }
  };
  const [importi, setImporti] = useState<Record<string, string>>({});
  const valore = (p: Proposta) => {
    const t = importi[p.id];
    return t === undefined ? p.proposto : Math.round((Number(t.replace(/\./g, '').replace(',', '.')) || 0) * 100) / 100;
  };

  async function applica() {
    const sel = proposte.filter(attiva);
    if (!sel.length) return toast('Nessuna voce selezionata');
    const periodoTesto = target === 'resto' ? `da ${MESI_LUNGHI[daMese]} a dicembre ${annoT}` : `per tutto il ${annoT}`;
    const copia = !esisteT && target === 'prossimo';
    if (!confirm(`Aggiornare il budget di ${sel.length} vo${sel.length === 1 ? 'ce' : 'ci'} ${periodoTesto}?${copia ? `\n\nIl budget ${annoT} non c'è ancora: le altre voci vengono copiate dal ${corrente.anno}.` : ''}`)) return;
    const base = new Map<string, Budget>();
    if (copia) for (const b of s.budget.filter((x) => x.anno === corrente.anno)) base.set(idBudget(annoT, b.livello, b.chiave), { ...b, anno: annoT, id: idBudget(annoT, b.livello, b.chiave), mensile: [...b.mensile] });
    for (const b of s.budget.filter((x) => x.anno === annoT)) base.set(b.id, { ...b, mensile: [...b.mensile] });
    for (const p of sel) {
      const id = idBudget(annoT, p.livello, p.chiave);
      const b = base.get(id) ?? { id, anno: annoT, livello: p.livello, chiave: p.chiave, mensile: Array(12).fill(0) };
      const v = valore(p);
      for (let i = daMese; i < 12; i++) b.mensile[i] = v;
      base.set(id, b);
    }
    await store.salvaBudget([...base.values()]);
    toast(`Budget ${annoT} aggiornato`);
    chiudi();
  }

  return (
    <div className="scheda pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <b style={{ fontSize: 14, display: 'flex', alignItems: 'center' }}>Proposta di budget mensile<Info a="budget/proposta" piccola /></b>
      <div className="segmenti" role="group" aria-label="Periodo da aggiornare">
        <button type="button" aria-pressed={target === 'resto'} onClick={() => setTarget('resto')}>Resto del {corrente.anno}</button>
        <button type="button" aria-pressed={target === 'prossimo'} onClick={() => setTarget('prossimo')}>Tutto il {corrente.anno + 1}</button>
      </div>
      {proposte.length === 0
        ? <div className="small muted">Il budget è già in linea con le medie (scarti entro il 10%).</div>
        : (
          <>
            <div className="small muted">Voci con scarto oltre il 10% o senza budget. Importo proposto: la media arrotondata per eccesso; puoi correggerlo. Le voci senza spese restano deselezionate.</div>
            <div>
              {proposte.map((p) => (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--line-soft)' }}>
                  <input type="checkbox" aria-label={`Aggiorna ${p.nome}`} checked={attiva(p)} style={{ width: 22, height: 22, flex: '0 0 auto' }}
                    onChange={(e) => cambia(p, e.target.checked)} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nome}</div>
                    <div className="small muted num">{p.livello === 'sotto' ? `${p.macro} · ` : ''}media {euro(p.media)} · ora {p.attuale > 0 ? euro(p.attuale) : '—'}</div>
                  </div>
                  <input inputMode="decimal" aria-label={`Nuovo budget mensile ${p.nome}`} value={importi[p.id] ?? String(p.proposto)}
                    onChange={(e) => setImporti({ ...importi, [p.id]: e.target.value })}
                    style={{ width: 84, minHeight: 44, textAlign: 'right', border: '1px solid var(--line)', borderRadius: 10, padding: '0 10px', font: 'inherit' }} />
                </div>
              ))}
            </div>
          </>
        )}
      <div className="due">
        <button type="button" className="btn bordo" onClick={chiudi}>Annulla</button>
        {proposte.length > 0 && <button type="button" className="btn" onClick={applica}>Applica</button>}
      </div>
    </div>
  );
}

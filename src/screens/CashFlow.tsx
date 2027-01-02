import { Info } from '../ui/comuni';
import { useMemo, useState } from 'react';
import { cifra } from '../data/privacy';
import { nuovoId, store, useStato } from '../data/store';
import { andamentoCassa, arrotondaProposta, budgetPerVoce, periodo, VOCE_COMUNI, VOCE_CONTRIBUTI, cashFlow, chiavePeriodo, dataBreve, euro, oggi, periodoDi, runRate, spostaPeriodo, type RigaCashFlow } from '../data/calc';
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
  const cf = useMemo(() => cashFlow(p, s.movimenti, s.categorie, s.conti, s.previsioni, oggiIso, s.patrimonio), [s.movimenti, s.categorie, s.conti, s.previsioni, s.patrimonio, p.inizio]);
  const andamento = useMemo(() => andamentoCassa(p, s.conti, s.movimenti, s.previsioni, oggiIso, s.categorie, g), [s.conti, s.movimenti, s.previsioni, s.categorie, p.inizio, g]);
  const chiave = chiavePeriodo(p);
  const futuro = p.inizio > oggiIso;
  const rr = useMemo(() => runRate(s.movimenti, s.categorie, s.conti, oggiIso, g), [s.movimenti, s.categorie, s.conti, g]);

  // Uscite previste dal budget: questo periodo oppure tutti i periodi dell'anno (es. a inizio anno).
  async function daBudget(tuttoAnno: boolean) {
    const periodi = tuttoAnno ? Array.from({ length: 12 }, (_, i) => periodo(p.anno, i, g)) : [p];
    const vociUscita = new Set(cf.uscite.map((r) => r.voce));
    const nuove: Previsione[] = [];
    for (const pp of periodi) {
      const k = chiavePeriodo(pp);
      const perVoce = budgetPerVoce(s.budget, s.categorie, pp.anno, pp.mese);
      // Azzero le uscite base del periodo che il budget non copre più, tranne le voci senza categoria di spesa (es. contributi).
      for (const x of s.previsioni.filter((x) => x.periodo === k && !x.straordinaria && vociUscita.has(x.voce) && !perVoce.has(x.voce) && x.voce !== VOCE_CONTRIBUTI && x.voce !== VOCE_COMUNI)) nuove.push({ ...x, importo: 0 });
      perVoce.forEach((v, voce) => nuove.push({ id: `${k}|${voce}`, periodo: k, voce, importo: Math.round(v), nota: 'dal budget' }));
    }
    if (!nuove.some((x) => x.importo > 0)) return toast(`Nessun budget per il ${p.anno}: impostalo in Altro → Definizione budget`);
    const testo = tuttoAnno ? `tutti i periodi del ${p.anno}` : 'questo periodo';
    if (!confirm(`Impostare le uscite previste di ${testo} uguali al budget? Entrate, contributi e partite straordinarie restano.`)) return;
    await store.salvaPrevisioni(nuove);
    toast(tuttoAnno ? `Previsioni ${p.anno} impostate dal budget` : 'Uscite previste = budget');
  }

  // Uscite: importo base = media degli ultimi 12 mesi (arrotondata). Entrate e straordinarie restano.
  async function daRunRate() {
    if (!rr.mesi) return toast('Servono almeno un mese chiuso di movimenti');
    const voci = cf.uscite.map((r) => ({ r, v: arrotondaProposta(rr.perVoce.get(r.voce) ?? 0) })).filter((x) => x.v > 0 || x.r.base);
    if (!voci.length) return toast('Nessuna spesa negli ultimi 12 mesi');
    if (!confirm(`Impostare le uscite previste di questo periodo alla media degli ultimi ${rr.mesi} mesi? Entrate e partite straordinarie restano.`)) return;
    await store.salvaPrevisioni(voci.map(({ r, v }) => ({
      id: `${chiave}|${r.voce}`, periodo: chiave, voce: r.voce, importo: v, nota: `media ${rr.mesi} mesi`, ...(r.base?.data ? { data: r.base.data } : {}),
    })));
    toast('Uscite previste aggiornate');
  }

  // Copia solo gli importi base: le partite straordinarie riguardano un solo periodo.
  async function copiaDa(tipo: 'previsto' | 'consuntivo') {
    const pp = spostaPeriodo(p, -1, g);
    const prec = cashFlow(pp, s.movimenti, s.categorie, s.conti, s.previsioni, oggiIso, s.patrimonio);
    const voci = [...prec.entrate, ...prec.uscite].map((r) => ({ r, v: tipo === 'previsto' ? r.base?.importo ?? 0 : r.consuntivo })).filter((x) => x.v !== 0);
    if (voci.length === 0) return toast('Il periodo precedente è vuoto');
    const basiAttuali = cf.previsioni.filter((x) => !x.straordinaria);
    if (basiAttuali.length && !confirm('Sostituire gli importi base di questo periodo? Le partite straordinarie restano.')) return;
    await store.salvaPrevisioni([
      ...basiAttuali.map((x) => ({ ...x, importo: 0 })),
      ...voci.map(({ r, v }) => ({
        id: `${chiave}|${r.voce}`, periodo: chiave, voce: r.voce, importo: Math.round(v),
        ...(tipo === 'previsto' && r.base?.nota ? { nota: r.base.nota } : {}),
      })),
    ]);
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
          return (
            <div key={r.voce} style={{ borderBottom: '1px solid var(--line-soft)' }}>
              <button type="button" onClick={() => setAperta(aperta === r.voce ? null : r.voce)} aria-expanded={aperta === r.voce}
                style={{ width: '100%', display: 'grid', gridTemplateColumns: '1.6fr 1fr 1fr 0.9fr', gap: 6, fontSize: 13, padding: '9px 0', alignItems: 'center', background: 'none', border: 0, textAlign: 'left' }}>
                <span>
                  {r.voce}
                  {(r.base?.nota || r.base?.data) && <span className="small muted" style={{ display: 'block', fontSize: 11.5 }}>{[r.base.data ? dataBreve(r.base.data) : '', r.base.nota ?? ''].filter(Boolean).join(' · ')}</span>}
                  {r.straordinarie.length > 0 && <span className="small muted" style={{ display: 'block', fontSize: 11.5 }}>base {euro(r.base?.importo ?? 0)}</span>}
                  {r.straordinarie.map((x) => (
                    <span key={x.id} className="small" style={{ display: 'block', fontSize: 11.5, color: 'var(--famiglia)' }}>+ {x.nota || 'straordinaria'}{x.data ? ` · ${dataBreve(x.data)}` : ''} · {euro(x.importo)}</span>
                  ))}
                </span>
                <span className="num" style={{ textAlign: 'right', color: 'var(--muted)', borderBottom: '1px dashed #C9C6BE', paddingBottom: 2 }}>{r.previsto ? euro(r.previsto) : '—'}</span>
                <span className="num" style={{ textAlign: 'right' }}>{euro(r.consuntivo)}</span>
                <span className={`num ${d > 0.5 ? 'ok-text' : d < -0.5 ? 'bad-text' : 'muted'}`} style={{ textAlign: 'right', fontWeight: 600 }}>
                  {r.previsto && !futuro ? cifra(`${d >= 0 ? '+' : '−'}${Math.round(Math.abs(d)).toLocaleString('it-IT')}`) : ''}
                </span>
              </button>
              {aperta === r.voce && <EditorPrevisione chiave={chiave} voce={r.voce} base={r.base} straordinarie={r.straordinarie} media={entrata ? undefined : rr.mesi ? { v: rr.perVoce.get(r.voce) ?? 0, mesi: rr.mesi } : undefined} chiudi={() => setAperta(null)} />}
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
  const inCorso = !futuro && p.fine > oggi();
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
          {riga(futuro ? 'Saldo conti oggi' : 'Saldo conti iniziale', n(cf.contiIniziale), futuro ? '—' : n(cf.contiIniziale), 'sotto')}
          {riga(futuro ? '− Carte da addebitare' : '− Carte da addebitare iniziali', cf.carteIniziale === null ? '—' : euro(-cf.carteIniziale), futuro || cf.carteIniziale === null ? '—' : euro(-cf.carteIniziale), 'sotto')}
          {riga(futuro ? 'Cassa netta di oggi' : 'Cassa netta iniziale', n(cf.cassaIniziale), futuro ? '—' : n(cf.cassaIniziale), 'normale', (cf.cassaIniziale ?? 0) < 0, !futuro && (cf.cassaIniziale ?? 0) < 0)}
          {riga('+ Entrate', euro(cf.totali.entrateP), euro(cf.totali.entrateC))}
          {riga('− Uscite', euro(cf.totali.usciteP), euro(cf.totali.usciteC))}
          {cf.altriMovimenti !== null && Math.abs(cf.altriMovimenti) >= 0.01 && riga('± Giroconti e altro', '', `${cf.altriMovimenti > 0 ? '+' : ''}${euro(cf.altriMovimenti)}`)}
          {cf.contiFinale !== null && riga(inCorso ? 'Saldo conti oggi' : 'Saldo conti finale', '', n(cf.contiFinale), 'sotto')}
          {cf.carteFinale !== null && riga(inCorso ? '− Carte da addebitare oggi' : '− Carte da addebitare a fine periodo', '', euro(-cf.carteFinale), 'sotto')}
          {riga('Cassa netta finale', n(finaleP), n(cf.cassaFinale), 'forte', (finaleP ?? 0) < 0, (cf.cassaFinale ?? 0) < 0)}
        </div>
        <p className="small muted" style={{ margin: '10px 0 0' }}>
          {cf.cassaIniziale === null
            ? 'La cassa si calcola dai saldi di apertura (1° dicembre 2026) in poi; prima di allora trovi solo entrate e uscite.'
            : <>Cassa netta = conti "Nel Cash Flow" meno le carte che vi verranno addebitate. Le spese con carta contano come uscite quando le fai: l'addebito della carta abbassa il saldo dei conti e, di pari importo, il debito delle carte, quindi non cambia la cassa netta. Le prime righe sono la situazione a inizio periodo, quelle in fondo la situazione {inCorso ? 'di oggi' : 'a fine periodo'}.{futuro ? ' Periodo non ancora iniziato: la previsione parte dalla situazione di oggi.' : ''}</>}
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
      <p className="small muted" style={{ margin: 0 }}><Info a="budget/cashflow" piccola etichetta="Istruzioni: cash flow e cassa prevista" /> Tocca una voce per cambiare l'importo base del mese o aggiungere una partita straordinaria (es. un premio assicurativo), con data facoltativa.</p>
      <div className="due">
        <button type="button" className="btn bordo" onClick={() => copiaDa('previsto')}>Copia previsto del periodo prima</button>
        <button type="button" className="btn bordo" onClick={() => copiaDa('consuntivo')}>Previsto = effettivo del periodo prima</button>
        <button type="button" className="btn bordo" style={{ gridColumn: "1 / -1" }} onClick={daRunRate}>Uscite previste = media 12 mesi</button>
        <button type="button" className="btn bordo" onClick={() => daBudget(false)}>Uscite previste = budget</button>
        <button type="button" className="btn bordo" onClick={() => daBudget(true)}>Tutto il {p.anno} dal budget</button>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: -6 }}><Info a="budget/scorciatoie" piccola etichetta="Istruzioni: scorciatoie delle previsioni" /></div>
    </>
  );
}

function vociLibere(s: ReturnType<typeof useStato>, presentiE: string[], presentiU: string[]) {
  const ord = [...s.categorie].filter((c) => c.attiva).sort((a, b) => a.ordine - b.ordine);
  const e = [...new Set(ord.filter((c) => c.tipo === 'entrata').map((c) => c.voceCashFlow || 'Altre entrate'))].filter((v) => !presentiE.includes(v));
  const u = [...new Set([...ord.filter((c) => c.tipo === 'spesa').map((c) => c.voceCashFlow || 'Altre spese'), 'Contributi Famiglia'])].filter((v) => !presentiU.includes(v));
  return { entrate: e, uscite: u };
}

function EditorPrevisione({ chiave, voce, base, straordinarie = [], media, chiudi }: { chiave: string; voce: string; base?: Previsione; straordinarie?: Previsione[]; media?: { v: number; mesi: number }; chiudi: () => void }) {
  const fmt = (n?: number) => (n ? String(n).replace('.', ',') : '');
  const num = (t: string) => Math.round((Number(t.replace(/\./g, '').replace(',', '.')) || 0) * 100) / 100;
  const [importo, setImporto] = useState(fmt(base?.importo));
  const [nota, setNota] = useState(base?.nota ?? '');
  const [data, setData] = useState(base?.data ?? '');
  const [nuova, setNuova] = useState(false);
  const [xDesc, setXDesc] = useState('');
  const [xImporto, setXImporto] = useState('');
  const [xData, setXData] = useState('');

  async function salvaBase() {
    const v = num(importo);
    await store.salvaPrevisioni([{ id: `${chiave}|${voce}`, periodo: chiave, voce, importo: v, ...(nota.trim() ? { nota: nota.trim() } : {}), ...(data ? { data } : {}) }]);
    toast('Importo base salvato');
    chiudi();
  }
  async function aggiungi() {
    const v = num(xImporto);
    if (!xDesc.trim() || !v) return toast('Scrivi descrizione e importo');
    await store.salvaPrevisioni([{ id: `${chiave}|${voce}|x|${nuovoId()}`, periodo: chiave, voce, importo: v, straordinaria: true, nota: xDesc.trim(), ...(xData ? { data: xData } : {}) }]);
    toast('Partita straordinaria aggiunta');
    setNuova(false); setXDesc(''); setXImporto(''); setXData('');
  }
  async function togli(x: Previsione) {
    if (!confirm(`Togliere "${x.nota}" (${euro(x.importo)})?`)) return;
    await store.salvaPrevisioni([{ ...x, importo: 0 }]);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '4px 0 12px' }}>
      {media && media.v > 0 && (
        <div className="small" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span className="muted">Media ultimi {media.mesi} mesi: <b className="num" style={{ color: 'var(--ink)' }}>{euro(media.v)}</b></span>
          <button type="button" className="link" style={{ minHeight: 44 }} onClick={() => { setImporto(String(arrotondaProposta(media.v))); setNota(`media ${media.mesi} mesi`); }}>Usa la media</button>
        </div>
      )}
      <div className="small muted" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4 }}>Importo base del mese</div>
      <div className="due">
        <label className="campo">Importo (€)<input inputMode="decimal" value={importo} onChange={(e) => setImporto(e.target.value)} /></label>
        <label className="campo">Data (facoltativa)<input type="date" value={data} onChange={(e) => setData(e.target.value)} /></label>
      </div>
      <label className="campo">Nota (facoltativa)<input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Es. d'estate niente gas" /></label>
      <div className="due">
        <button type="button" className="btn bordo" onClick={chiudi}>Chiudi</button>
        <button type="button" className="btn pieno" onClick={salvaBase}>Salva base</button>
      </div>

      <div className="small muted" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 6 }}>Partite straordinarie</div>
      {straordinarie.length === 0 && !nuova && <div className="small muted">Nessuna in questo periodo.</div>}
      {straordinarie.map((x) => (
        <div key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <span style={{ flex: 1 }}>{x.nota}{x.data ? <span className="muted"> · {dataBreve(x.data)}</span> : ''}</span>
          <b className="num">{euro(x.importo)}</b>
          <button type="button" className="icona-btn" aria-label={`Togli ${x.nota}`} onClick={() => togli(x)} style={{ color: 'var(--bad-text)' }}><Icona nome="cestino" size={18} /></button>
        </div>
      ))}
      {nuova ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--famiglia-soft)', borderRadius: 12, padding: 10 }}>
          <label className="campo">Descrizione<input value={xDesc} onChange={(e) => setXDesc(e.target.value)} placeholder="Es. premio assicurazione casa" autoFocus /></label>
          <div className="due">
            <label className="campo">Importo (€)<input inputMode="decimal" value={xImporto} onChange={(e) => setXImporto(e.target.value)} /></label>
            <label className="campo">Data (facoltativa)<input type="date" value={xData} onChange={(e) => setXData(e.target.value)} /></label>
          </div>
          <div className="due">
            <button type="button" className="btn bordo" onClick={() => setNuova(false)}>Annulla</button>
            <button type="button" className="btn pieno" onClick={aggiungi}>Aggiungi</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn" onClick={() => setNuova(true)}>+ Aggiungi partita straordinaria</button>
      )}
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

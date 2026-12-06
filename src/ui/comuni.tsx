import { INFO_PER_TITOLO } from '../data/istruzioni';
import { useEffect, useState, type ReactNode } from 'react';
import type { StatoBudget } from '../data/calc';
import { cambiaContabilita, storeFamiglia, useContabilita } from '../data/store';

// ---------- Navigazione (hash: funziona su GitHub Pages senza configurazioni) ----------
export function useRotta() {
  const leggi = () => window.location.hash.replace(/^#\/?/, '') || 'home';
  const [rotta, setRotta] = useState(leggi);
  useEffect(() => {
    const f = () => { setRotta(leggi()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  const [percorso, query = ''] = rotta.split('?');
  return { percorso, parametri: new URLSearchParams(query) };
}
export const vai = (percorso: string) => { window.location.hash = `/${percorso}`; };

// ---------- Icone (tratto, 24×24) ----------
const P: Record<string, ReactNode> = {
  home: <path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z" />,
  lista: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  piu: <path d="M12 5v14M5 12h14" />,
  report: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  altro: <><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></>,
  bilancio: <path d="M4 4v16h16M8 14l4-4 3 3 5-6" />,
  budget: <><circle cx="12" cy="12" r="9" /><path d="M12 3v9l6 4" /></>,
  patrimonio: <path d="M3 21h18M5 21V10l7-5 7 5v11M9 21v-6h6v6" />,
  sx: <path d="M15 6l-6 6 6 6" />,
  dx: <path d="M9 6l6 6-6 6" />,
  giu: <path d="M6 9l6 6 6-6" />,
  chiudi: <path d="M6 6l12 12M18 6L6 18" />,
  calendario: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  carta: <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></>,
  foto: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  cerca: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>,
  cestino: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  nota: <><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 13h7M9 17h5" /></>,
  puntina: <><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z" /><path d="M12 14v7" /></>,
  occhio: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  occhioChiuso: <><path d="M3 3l18 18M10.6 5.1A10 10 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3.2 4.2M6.6 6.6C3.7 8.5 2 12 2 12s3.5 7 10 7a9.7 9.7 0 005.4-1.6" /><path d="M9.9 9.9a3 3 0 004.2 4.2" /></>,
  lucchetto: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 018 0v4" /></>,
  impronta: <path d="M12 11v3a6 6 0 01-1 3.3M8 11a4 4 0 018 0v1.5M5 13.5V11a7 7 0 0112.6-4.2M19 11v2a10 10 0 01-.8 4M15.8 15a9.8 9.8 0 01-1.5 4.5M8.2 15.8A11 11 0 017 20" />,
};
export function Icona({ nome, size = 22, spessore = 2 }: { nome: keyof typeof P | string; size?: number; spessore?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={spessore} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[nome]}
    </svg>
  );
}

// ---------- Barra di navigazione ----------
export function Nav({ attiva, senzaPiu = false }: { attiva: string; senzaPiu?: boolean }) {
  const famiglia = useContabilita() === 'famiglia';
  const voce = (id: string, etichetta: string, icona: string) => (
    <button type="button" onClick={() => vai(id)} aria-current={attiva === id ? 'page' : undefined}>
      <Icona nome={icona} />{etichetta}
    </button>
  );
  return (
    <>
      {!senzaPiu && (
        <button type="button" className={`piu-fisso${famiglia ? ' famiglia' : ''}`} aria-label="Nuovo movimento" onClick={() => vai('nuovo')}>
          <Icona nome="piu" size={28} spessore={2.6} />
        </button>
      )}
      <nav className={`nav${famiglia ? ' famiglia' : ''}`} aria-label="Navigazione principale">
        {voce('home', 'Home', 'home')}
        {voce('movimenti', 'Movimenti', 'lista')}
        {voce('bilancio', 'Bilancio', 'bilancio')}
        {voce('budget', 'Budget', 'budget')}
        {voce('patrimonio', 'Patrimonio', 'patrimonio')}
      </nav>
    </>
  );
}

/** Icona (i): apre le Istruzioni al capitolo o alla scheda indicata («capitolo» o «capitolo/scheda»). */
export function Info({ a, piccola = false, etichetta = 'Istruzioni' }: { a?: string; piccola?: boolean; etichetta?: string }) {
  if (!a) return null;
  const [c, s] = a.split('/');
  return (
    <button type="button" className={`icona-btn info${piccola ? ' piccola' : ''}`} aria-label={etichetta} title={etichetta}
      onClick={(e) => { e.stopPropagation(); vai(`altro/istruzioni?c=${c}${s ? `&s=${s}` : ''}`); }}>
      <Icona nome="info" size={piccola ? 18 : 22} />
    </button>
  );
}

/** Report (grafici), Altro e (i): sempre in alto a destra. */
export function AzioniTestata({ info }: { info?: string }) {
  return (
    <div className="azioni-testata">
      <Info a={info} />
      <button type="button" className="icona-btn" aria-label="Report" title="Report" onClick={() => vai('report')}><Icona nome="report" /></button>
      <button type="button" className="icona-btn" aria-label="Altro" title="Altro" onClick={() => vai('altro')}><Icona nome="altro" /></button>
    </div>
  );
}

// ---------- Budget ----------
export const classeStato = (s: StatoBudget) => (s === 'oltre' ? 'bad' : s === 'attenzione' ? 'warn' : 'ok');

export function BarraBudget({ speso, budget, stato }: { speso: number; budget: number; stato: StatoBudget }) {
  const p = budget > 0 ? Math.min(100, (speso / budget) * 100) : speso > 0 ? 100 : 0;
  return <div className="barra"><i className={`${classeStato(stato)}-fill`} style={{ width: `${p}%` }} /></div>;
}

// ---------- Avviso temporaneo ----------
let mostraToast: (t: string) => void = () => {};
export const toast = (t: string) => mostraToast(t);
export function Toast() {
  const [testo, setTesto] = useState<string | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    mostraToast = (t) => { setTesto(t); window.clearTimeout(timer); timer = window.setTimeout(() => setTesto(null), 2200); };
    return () => window.clearTimeout(timer);
  }, []);
  return testo ? <div className="toast" role="status">{testo}</div> : null;
}

/** Etichetta della contabilità attiva: toccandola si passa all'altra (la prima volta alla Famiglia: impostazione). */
export function EtichettaContabilita() {
  const c = useContabilita();
  const altra = c === 'famiglia' ? 'personale' : 'famiglia';
  return (
    <button type="button" className={`etichetta-contab${c === 'famiglia' ? ' famiglia' : ''}`} title="Cambia contabilità"
      onClick={() => (altra === 'famiglia' && !storeFamiglia.get().impostazioni.membri?.length ? vai('altro/famiglia') : cambiaContabilita(altra))}>
      {c === 'famiglia' ? 'Famiglia' : 'Personale'}
    </button>
  );
}

export function TestataChiara({ titolo, children, info }: { titolo: string; children?: ReactNode; info?: string }) {
  return (
    <header className="testata-chiara">
      <div className="testata-riga"><h1 style={titolo.length > 14 ? { fontSize: 20, lineHeight: 1.1 } : undefined}>{titolo}</h1><EtichettaContabilita /><AzioniTestata info={info ?? INFO_PER_TITOLO[titolo]} /></div>
      {children}
    </header>
  );
}

export function Selettore<T extends string>({ valori, valore, onCambia, etichetta }: { valori: { v: T; t: string }[]; valore: T; onCambia: (v: T) => void; etichetta: string }) {
  return (
    <div className="segmenti" role="group" aria-label={etichetta}>
      {valori.map((x) => <button key={x.v} type="button" aria-pressed={valore === x.v} onClick={() => onCambia(x.v)}>{x.t}</button>)}
    </div>
  );
}

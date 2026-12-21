// Patrimonio: valori delle posizioni, debiti a rate, riepilogo per classe e "cuscinetti" di disponibilità.
import type { Conto, Movimento, PianoRate, Posizione } from './types';
import { saldoConto, creditoFamiglia } from './calc';

const r2 = (n: number) => Math.round(n * 100) / 100;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const oggiIso = () => iso(new Date());

/** Data della rata n (1 = prima). */
export function dataRata(p: PianoRate, n: number): string {
  const [a, m, g] = p.primaRata.split('-').map(Number);
  const d = new Date(a, m - 1 + (n - 1), 1);
  const ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return iso(new Date(d.getFullYear(), d.getMonth(), Math.min(g, ultimo)));
}

/** Rate pagate fino alla data compresa. */
export function ratePagate(p: PianoRate, data: string): number {
  let n = 0;
  while (n < p.numeroRate && dataRata(p, n + 1) <= data) n++;
  return n;
}

/** Rata alla francese per un capitale da rimborsare in n rate mensili. */
export function rataFrancese(capitale: number, tassoAnnuo: number, n: number): number {
  if (n <= 0) return capitale;
  const r = tassoAnnuo / 12;
  return r2(r === 0 ? capitale / n : (capitale * r) / (1 - Math.pow(1 + r, -n)));
}

export interface RigaPiano { n: number; data: string; rata: number; capitale: number; interessi: number; residuo: number }

/**
 * Piano rata per rata: quota capitale, quota interessi, residuo (ammortamento alla francese, interessi mensili).
 * Le estinzioni parziali tolgono capitale dopo la rata che le precede; poi la rata si ricalcola sulle rate rimaste
 * («riduce la rata», durata uguale) oppure resta uguale e il mutuo finisce prima («riduce la durata»).
 */
export function piano(p: PianoRate): RigaPiano[] {
  const out: RigaPiano[] = [];
  const r = p.tassoAnnuo / 12;
  const est = [...(p.estinzioni ?? [])].sort((a, b) => a.data.localeCompare(b.data));
  let residuo = p.importo, rata = p.rata, i = 0;
  for (let n = 1; n <= p.numeroRate && residuo > 0.004; n++) {
    const data = dataRata(p, n);
    while (i < est.length && est[i].data < data) {
      residuo = r2(Math.max(0, residuo - est[i].importo));
      if (est[i].riduce === 'rata') rata = rataFrancese(residuo, p.tassoAnnuo, p.numeroRate - n + 1);
      i++;
    }
    if (residuo <= 0.004) break;
    const interessi = r2(residuo * r);
    const capitale = r2(Math.min(residuo, rata - interessi));
    residuo = r2(residuo - capitale);
    out.push({ n, data, rata: r2(capitale + interessi), capitale, interessi, residuo });
  }
  return out;
}

/** Debito residuo a una data: rate pagate e rimborsi anticipati fatti fino a quel giorno compreso. */
export function residuo(p: PianoRate, data = oggiIso()): number {
  const righe = piano(p).filter((x) => x.data <= data);
  let res = righe.length ? righe[righe.length - 1].residuo : p.importo;
  const dopo = righe.length ? righe[righe.length - 1].data : '';
  for (const e of p.estinzioni ?? []) if (e.data >= dopo && e.data <= data) res = r2(Math.max(0, res - e.importo));
  return res;
}

/** Rata in vigore a una data (dopo un'estinzione parziale può essere più bassa). */
export function rataAl(p: PianoRate, data = oggiIso()): number {
  const righe = piano(p);
  const r = righe.find((x) => x.data.slice(0, 7) >= data.slice(0, 7)) ?? righe[righe.length - 1];
  return r ? r.rata : p.rata;
}

/** Quota interessi della rata pagata in quella data (la rata del mese, o la più vicina). */
export function interessiRata(p: PianoRate, data: string): number {
  const righe = piano(p);
  const mese = data.slice(0, 7);
  const r = righe.find((x) => x.data.slice(0, 7) === mese) ?? righe[Math.max(0, ratePagate(p, data) - 1)];
  return r ? r.interessi : 0;
}

// ---------- Valori ----------
export const isDebito = (p: Posizione) => p.classe === 'debito';

/** Valore della posizione (negativo per i debiti). */
export function valore(p: Posizione, data = oggiIso()): number {
  if (isDebito(p)) return p.piano ? -residuo(p.piano, data) : -(p.valore ?? p.capitale ?? 0);
  return p.valore ?? p.capitale ?? 0;
}

/** Valore che conta nel patrimonio: le start-up "in osservazione" non oltre il capitale, le "compromesse" zero. */
export function valorePrudente(p: Posizione): number {
  const v = valore(p);
  if (p.classe !== 'startup') return v;
  if (p.statoStartup === 'compromessa') return 0;
  if (p.statoStartup === 'osservazione') return Math.min(v, p.capitale ?? v);
  return v;
}

/** Andamento rispetto al capitale (null se il capitale non si conosce, es. previdenza). */
export function andamento(p: Posizione): number | null {
  if (isDebito(p) || p.capitale === undefined || p.valore === undefined) return null;
  return r2(p.valore - p.capitale);
}

export const attive = (pos: Posizione[]) => pos.filter((p) => !p.eliminato && !p.chiusa);

// ---------- Riepilogo ----------
export type ClasseRiepilogo = 'liquidita' | 'deposito' | 'investimenti' | 'startup' | 'previdenza' | 'immobiliare' | 'altro' | 'famiglia';
export const NOMI_CLASSI: Record<ClasseRiepilogo, string> = {
  liquidita: 'Liquidità', deposito: 'Conti deposito', investimenti: 'Investimenti', startup: 'Start-up',
  previdenza: 'Previdenza', immobiliare: 'Immobiliare (netto)', altro: 'Crediti e altro', famiglia: 'Quota Famiglia',
};
export const COLORI_CLASSI: Record<ClasseRiepilogo, string> = {
  liquidita: '#0E5E5A', deposito: '#4F9A94', investimenti: '#3B4A9C', startup: '#7A3E8E',
  previdenza: '#8A5300', immobiliare: '#9C3B3B', altro: '#5B6169', famiglia: '#1F6FB2',
};

export interface Riepilogo {
  perClasse: Record<ClasseRiepilogo, number>;
  netto: number;
  liquidita: number;       // emergenza
  disponibilita: number;   // liquidità + depositi + investimenti svincolabili
  vincolato: number;       // posizioni vincolate (es. per un figlio)
  possibileRecupero: number; // start-up compromesse: stima non contata
  debitiConti: number;     // debiti verso componenti (Famiglia) o carte già nella liquidità
}

interface DatiContabilita { conti: Conto[]; movimenti: Movimento[]; patrimonio: Posizione[] }

/** Riepilogo di una contabilità. `quotaFamiglia` (0–1) aggiunge la quota del patrimonio di Famiglia, senza vincolati. */
export function riepilogo(d: DatiContabilita, opz: { famiglia?: DatiContabilita; quotaFamiglia?: number } = {}): Riepilogo {
  const c: Record<ClasseRiepilogo, number> = { liquidita: 0, deposito: 0, investimenti: 0, startup: 0, previdenza: 0, immobiliare: 0, altro: 0, famiglia: 0 };
  let debitiConti = 0, vincolato = 0, possibileRecupero = 0, svincolabili = 0;
  for (const conto of d.conti.filter((x) => x.attivo && x.nelPatrimonio)) {
    const s = saldoConto(conto, d.movimenti);
    if (conto.membro) { c.altro += s; debitiConti += s; } else if (conto.tipo === 'deposito') c.deposito += s; else c.liquidita += s;
  }
  c.altro += creditoFamiglia(d.movimenti);
  const pos = attive(d.patrimonio);
  for (const p of pos) {
    const v = valorePrudente(p);
    if (p.vincolataPer) vincolato += v;
    if (p.classe === 'startup' && p.statoStartup === 'compromessa') possibileRecupero += valore(p);
    if (p.classe === 'debito') { c.immobiliare += v; continue; } // i debiti delle case riducono l'immobiliare
    const k: ClasseRiepilogo = p.classe === 'altro' ? 'altro' : p.classe;
    c[k] += v;
    if (p.classe === 'investimenti' && p.svincolabile !== false && !p.vincolataPer) svincolabili += v;
  }
  if (opz.famiglia && opz.quotaFamiglia) {
    const f = riepilogo(opz.famiglia);
    c.famiglia = (f.netto - f.vincolato) * opz.quotaFamiglia;
  }
  (Object.keys(c) as ClasseRiepilogo[]).forEach((k) => { c[k] = r2(c[k]); });
  const netto = r2(Object.values(c).reduce((t, v) => t + v, 0));
  return {
    perClasse: c, netto, liquidita: c.liquidita, disponibilita: r2(c.liquidita + c.deposito + svincolabili),
    vincolato: r2(vincolato), possibileRecupero: r2(possibileRecupero), debitiConti: r2(debitiConti),
  };
}

// ---------- Rate dei debiti nel Conto Economico ----------
// Le posizioni di debito di tutte le contabilità, per riconoscere le rate tra le spese.
let debitiRate: Posizione[] = [];
export function registraDebiti(pos: Posizione[]) {
  debitiRate = pos.filter((p) => !p.eliminato && p.classe === 'debito' && p.piano && p.categoriaRataId);
}

/** Se il movimento è la rata di un debito: quota interessi (spesa) e quota capitale (rimborso, non è una spesa). */
export function divisioneRata(m: Movimento): { interessi: number; capitale: number } | null {
  if (m.tipo !== 'spesa' || !m.categoriaId || !debitiRate.length) return null;
  const d = debitiRate.find((p) => p.categoriaRataId === m.categoriaId && Math.abs(m.importo - rataAl(p.piano!, m.data)) < 1 && (!p.separaRateDal || m.data >= p.separaRateDal));
  if (!d) return null;
  const interessi = Math.min(m.importo, interessiRata(d.piano!, m.data));
  return { interessi, capitale: r2(m.importo - interessi) };
}

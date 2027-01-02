// Calcoli: periodi contabili, saldi, Conto Economico, budget (specifiche, sezione 4).
import type { Budget, Categoria, Conto, Impostazioni, Movimento, Posizione, Previsione } from './types';
import { cifreNascoste, MASCHERA } from './privacy';
import { divisioneRata } from './patrimonio';

// ---------- Date ----------
const pad = (n: number) => String(n).padStart(2, '0');
export const daIso = (s: string) => { const [a, m, g] = s.split('-').map(Number); return new Date(a, m - 1, g); };
export const isoData = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const oggi = () => isoData(new Date());
export const ultimoGiorno = (anno: number, mese0: number) => new Date(anno, mese0 + 1, 0).getDate();
const dataDi = (anno: number, mese0: number, giorno: number) => {
  const d = new Date(anno, mese0, 1);
  return isoData(new Date(d.getFullYear(), d.getMonth(), Math.min(giorno, ultimoGiorno(d.getFullYear(), d.getMonth()))));
};

export const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
export const MESI_BREVI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const maiuscola = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface Periodo {
  anno: number;
  mese: number; // 0–11, mese in cui il periodo inizia (e da cui prende il nome)
  inizio: string; // incluso
  fine: string; // escluso
  etichetta: string; // "Dicembre 2026"
  intervallo: string; // "5 dic – 4 gen" oppure "1 – 31 dic"
}

// Periodo che inizia il giorno `giornoInizio` del mese (31 = ultimo giorno del mese).
export function periodo(anno: number, mese0: number, giornoInizio: number): Periodo {
  const d = new Date(anno, mese0, 1);
  const a = d.getFullYear(), m = d.getMonth();
  const inizio = dataDi(a, m, giornoInizio);
  const fine = dataDi(a, m + 1, giornoInizio);
  const ultimo = daIso(fine);
  ultimo.setDate(ultimo.getDate() - 1);
  const i = daIso(inizio);
  const intervallo = i.getMonth() === ultimo.getMonth()
    ? `${i.getDate()} – ${ultimo.getDate()} ${MESI_BREVI[i.getMonth()]}`
    : `${i.getDate()} ${MESI_BREVI[i.getMonth()]} – ${ultimo.getDate()} ${MESI_BREVI[ultimo.getMonth()]}`;
  return { anno: a, mese: m, inizio, fine, etichetta: `${maiuscola(MESI[m])} ${a}`, intervallo };
}

export function periodoDi(dataIso: string, giornoInizio: number): Periodo {
  const [a, m] = dataIso.split('-').map(Number);
  const corrente = periodo(a, m - 1, giornoInizio);
  return dataIso < corrente.inizio ? periodo(a, m - 2, giornoInizio) : corrente;
}

export const spostaPeriodo = (p: Periodo, delta: number, giornoInizio: number) => periodo(p.anno, p.mese + delta, giornoInizio);

// Il Conto Economico usa il mese solare, salvo l'interruttore in Impostazioni.
export const giornoInizioPml = (imp: Impostazioni) => (imp.pmlUsaPeriodo ? imp.giornoInizioPeriodo : 1);

export const nelPeriodo = (movimenti: Movimento[], p: { inizio: string; fine: string }) =>
  movimenti.filter((m) => !m.eliminato && m.data >= p.inizio && m.data < p.fine);

// ---------- Importi ----------
const fmt0 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 });
const fmt2 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function euro(n: number, decimali: boolean | 'auto' = 'auto') {
  return cifreNascoste() ? `${MASCHERA} €` : euroVisibile(n, decimali);
}
/** Come euro(), ma sempre in chiaro (es. l'importo che si sta digitando). */
export function euroVisibile(n: number, decimali: boolean | 'auto' = 'auto') {
  const usa2 = decimali === true || (decimali === 'auto' && Math.round(n * 100) % 100 !== 0);
  const s = (usa2 ? fmt2 : fmt0).format(Math.abs(n));
  return `${n < -0.004 ? '−' : ''}${s} €`;
}
export const euroSegno = (n: number) => `${n > 0.004 && !cifreNascoste() ? '+' : ''}${euro(n)}`;

// Quota personale di una spesa (una spesa comune pesa solo per la parte non comune).
/** Personale: bonifico ricevuto da un conto della Famiglia (rimborso, restituzione di contributi): esce da nessun mio conto. */
export const daFamiglia = (m: Movimento) => m.tipo === 'giroconto' && !m.contoId && (m.causale === 'dalla_famiglia' || m.causale === 'rimborso_componente' || m.causale === 'restituzione_contributo');
export const quotaPersonale = (m: Movimento) => (m.comune ? 1 - (m.quotaComune ?? 1) : 1);

// ---------- Saldi ----------
export function saldoConto(conto: Conto, movimenti: Movimento[], finoA?: string) {
  let s = conto.saldoIniziale;
  for (const m of movimenti) {
    if (m.eliminato || m.data < conto.dataSaldoIniziale || (finoA && m.data >= finoA)) continue;
    if (m.tipo === 'entrata' && m.contoId === conto.id) s += m.importo;
    else if (m.tipo === 'spesa' && m.contoId === conto.id) s -= m.importo;
    else if (m.tipo === 'giroconto') {
      if (m.contoId === conto.id) s -= m.importo;
      if (m.contoDestId === conto.id) s += m.importo;
    }
  }
  return Math.round(s * 100) / 100;
}

// Credito verso la contabilità di Famiglia: spese comuni anticipate e non ancora rimborsate.
export const creditoFamiglia = (movimenti: Movimento[]) =>
  movimenti
    .filter((m) => !m.eliminato && m.tipo === 'spesa' && m.comune && m.statoComune !== 'rimborsata' && m.statoComune !== 'contributo')
    .reduce((t, m) => t + m.importo * (m.quotaComune ?? 1), 0);

// ---------- Conto Economico ----------
export interface ContoEconomico {
  entrate: number;
  spese: number; // spese personali (quota personale, rettifiche incluse)
  contributiFamiglia: number;
  capitaleRimborsato: number; // di cui quota capitale delle rate dei mutui (già nelle spese): riduce il debito, resta nel patrimonio
  investitoPatrimonio: number; // spese capitalizzate (es. acquisto casa): vanno nel patrimonio
  contributiStraordinari: number; // Famiglia: spese pagate dai componenti (conti «Anticipato da…») meno i rimborsi: finanziano le spese come le entrate
  risparmio: number;
  perCategoria: Map<string, number>; // id categoria → importo (spese personali o entrate)
  perMacro: Map<string, number>; // macro di spesa → importo
}

export function contoEconomico(movimenti: Movimento[], categorie: Categoria[], conti?: Conto[]): ContoEconomico {
  const cat = new Map(categorie.map((c) => [c.id, c]));
  const perCategoria = new Map<string, number>();
  const perMacro = new Map<string, number>();
  let entrate = 0, spese = 0, contributiFamiglia = 0, capitaleRimborsato = 0, investitoPatrimonio = 0;
  for (const m of movimenti) {
    if (m.eliminato) continue;
    if (m.tipo === 'entrata') {
      entrate += m.importo;
      if (m.categoriaId) perCategoria.set(m.categoriaId, (perCategoria.get(m.categoriaId) ?? 0) + m.importo);
    } else if (m.tipo === 'spesa') {
      const c = m.categoriaId ? cat.get(m.categoriaId) : undefined;
      if (c?.capitalizzata) { investitoPatrimonio += m.importo * quotaPersonale(m); continue; }
      // Bilancio famigliare: la rata intera è spesa (riduce il reddito disponibile); la quota capitale è indicata a parte.
      const rata = divisioneRata(m);
      if (rata) capitaleRimborsato += rata.capitale * quotaPersonale(m);
      const v = m.importo * quotaPersonale(m);
      spese += v;
      // Quota comune anticipata o lasciata alla Famiglia: conta come contributo (si bilancia tra i componenti);
      // se la Famiglia la rimborsa dal conto comune, no.
      if (m.comune && m.statoComune !== 'rimborsata') contributiFamiglia += m.importo * (m.quotaComune ?? 1);
      if (m.categoriaId) {
        perCategoria.set(m.categoriaId, (perCategoria.get(m.categoriaId) ?? 0) + v);
        const macro = cat.get(m.categoriaId)?.macro ?? 'Da classificare';
        perMacro.set(macro, (perMacro.get(macro) ?? 0) + v);
      }
    } else if (m.tipo === 'giroconto' && m.causale === 'contributo_famiglia') {
      contributiFamiglia += m.importo;
    } else if (m.tipo === 'giroconto' && m.causale === 'conguaglio_famiglia') {
      // Bonifico di conguaglio tra i componenti: chi paga contribuisce di più, chi riceve di meno.
      contributiFamiglia += m.contoId ? m.importo : -m.importo;
    } else if (m.tipo === 'giroconto' && daFamiglia(m)) {
      // Bonifico ricevuto dalla Famiglia (rimborso di spese anticipate o restituzione di contributi): contributo netto più basso.
      contributiFamiglia -= m.importo;
    }
  }
  // Famiglia: le spese pagate da voi sono contributi (straordinari), quindi l'avanzo le conta come le entrate.
  const contributiStraordinari = conti?.some((c) => c.membro) ? contributiRicevuti(movimenti, conti).straordinari : 0;
  return { entrate, spese, contributiFamiglia, capitaleRimborsato, investitoPatrimonio, contributiStraordinari, risparmio: entrate + contributiStraordinari - spese - contributiFamiglia, perCategoria, perMacro };
}

/**
 * Personale: contributi alla Famiglia divisi in
 * - ordinari: versamenti pianificati (giroconti «Contributo Famiglia», es. la quota per il mutuo), meno le restituzioni;
 * - straordinari: spese comuni anticipate o abbuonate, conguagli tra voi, meno i rimborsi ricevuti dalla Famiglia.
 */
export function contributiPersonali(movimenti: Movimento[]): { ordinari: number; straordinari: number } {
  let ordinari = 0, straordinari = 0;
  for (const m of movimenti) {
    if (m.eliminato) continue;
    if (m.tipo === 'spesa' && m.comune && m.statoComune !== 'rimborsata') straordinari += m.importo * (m.quotaComune ?? 1);
    else if (m.tipo !== 'giroconto') continue;
    else if (m.causale === 'contributo_famiglia') ordinari += m.importo;
    else if (m.causale === 'conguaglio_famiglia') straordinari += m.contoId ? m.importo : -m.importo;
    else if (daFamiglia(m)) { if (m.causale === 'restituzione_contributo') ordinari -= m.importo; else straordinari -= m.importo; }
  }
  return { ordinari: Math.round(ordinari * 100) / 100, straordinari: Math.round(straordinari * 100) / 100 };
}

/**
 * Famiglia: da dove arrivano i soldi.
 * - ordinari: entrate sui contributi dei componenti (versamenti dai conti personali), meno le restituzioni;
 * - altre entrate: tutte le altre entrate della Famiglia;
 * - straordinari: spese pagate da voi (conti «Anticipato da…»), meno i rimborsi fatti dalla Famiglia.
 */
export function contributiRicevuti(movimenti: Movimento[], conti: Conto[]): { ordinari: number; altreEntrate: number; straordinari: number } {
  const anticipi = new Set(conti.filter((c) => c.membro).map((c) => c.id));
  let ordinari = 0, altreEntrate = 0, straordinari = 0;
  for (const m of movimenti) {
    if (m.eliminato) continue;
    if (m.tipo === 'entrata') { if (m.categoriaId?.startsWith('fe-contributo-')) ordinari += m.importo; else altreEntrate += m.importo; }
    else if (m.tipo === 'spesa' && anticipi.has(m.contoId)) straordinari += m.importo;
    else if (m.tipo === 'giroconto' && m.causale === 'rimborso_componente') straordinari -= m.importo;
  }
  const r = (x: number) => Math.round(x * 100) / 100;
  return { ordinari: r(ordinari), altreEntrate: r(altreEntrate), straordinari: r(straordinari) };
}

// ---------- Budget ----------
export const idBudget = (anno: number, livello: 'macro' | 'sotto', chiave: string) => `${anno}|${livello}|${chiave}`;

// Budget di una voce per un insieme di mesi (0–11) dell'anno.
export function budgetVoce(budget: Budget[], categorie: Categoria[], anno: number, livello: 'macro' | 'sotto', chiave: string, mesi: number[]): number | null {
  const somma = (b: Budget) => mesi.reduce((t, i) => t + (b.mensile[i] ?? 0), 0);
  const proprio = budget.find((b) => b.id === idBudget(anno, livello, chiave));
  const haProprio = !!proprio && proprio.mensile.some((v) => v > 0);
  if (livello === 'sotto') return haProprio ? somma(proprio!) : null;
  // Macro: mese per mese il maggiore tra il budget proprio e la somma delle sottocategorie
  // (se il proprio è più alto, la differenza copre le voci senza budget o fa da cuscinetto).
  const voci = sommaVociBudget(budget, categorie, anno, chiave);
  if (!haProprio && !voci) return null;
  return mesi.reduce((t, i) => t + Math.max(haProprio ? proprio!.mensile[i] ?? 0 : 0, voci?.[i] ?? 0), 0);
}

/** Somma mese per mese dei budget delle sottocategorie di una macro (null se nessuna ha budget). */
export function sommaVociBudget(budget: Budget[], categorie: Categoria[], anno: number, macro: string): number[] | null {
  const tot = Array(12).fill(0);
  let trovato = false;
  for (const c of categorie.filter((x) => x.tipo === 'spesa' && x.macro === macro)) {
    const b = budget.find((x) => x.id === idBudget(anno, 'sotto', c.id));
    if (b && b.mensile.some((v) => v > 0)) { b.mensile.forEach((v, i) => { tot[i] += v ?? 0; }); trovato = true; }
  }
  return trovato ? tot : null;
}

/** Budget di un mese ripartito per voce di Cash Flow: sottocategorie sulla loro voce, il resto della macro sulla voce prevalente. */
export function budgetPerVoce(budget: Budget[], categorie: Categoria[], anno: number, mese: number): Map<string, number> {
  const out = new Map<string, number>();
  const add = (v: string, x: number) => { if (x > 0) out.set(v, (out.get(v) ?? 0) + x); };
  for (const m of macroDiSpesa(categorie)) {
    const subs = categorie.filter((c) => c.tipo === 'spesa' && c.macro === m);
    const voceDi = (c: Categoria) => c.voceCashFlow || 'Altre spese';
    let somma = 0;
    for (const c of subs) { const b = budgetVoce(budget, categorie, anno, 'sotto', c.id, [mese]) ?? 0; somma += b; add(voceDi(c), b); }
    const resto = (budgetVoce(budget, categorie, anno, 'macro', m, [mese]) ?? 0) - somma;
    if (resto > 0.005 && subs.length) {
      const conta = new Map<string, number>();
      subs.filter((c) => c.attiva).forEach((c) => conta.set(voceDi(c), (conta.get(voceDi(c)) ?? 0) + 1));
      const prevalente = [...conta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? voceDi(subs[0]);
      add(prevalente, resto);
    }
  }
  return out;
}

export type StatoBudget = 'ok' | 'attenzione' | 'oltre';
export const statoBudget = (speso: number, budget: number): StatoBudget => {
  const p = budget > 0 ? speso / budget : speso > 0 ? 2 : 0;
  return p > 1 ? 'oltre' : p >= 0.9 ? 'attenzione' : 'ok';
};

export const macroDiSpesa = (categorie: Categoria[]) => [...new Set(categorie.filter((c) => c.tipo === 'spesa' && c.attiva).map((c) => c.macro))];

// ---------- Copertura delle carte di credito ----------
// Per ogni conto su cui vengono addebitate delle carte: quanto devono le carte, il saldo "al netto delle carte"
// e i prossimi addebiti con il saldo previsto dopo ciascuno (stipendi in arrivo non considerati).
export interface AddebitoCarta { carta: Conto; data: string; chiusura: string; importo: number; stimato: boolean; saldoDopo: number }
export interface CoperturaCarte { conto: Conto; saldo: number; debitoCarte: number; netto: number; addebiti: AddebitoCarta[]; primoScoperto?: AddebitoCarta }

const piuUnGiorno = (iso: string) => { const d = daIso(iso); d.setDate(d.getDate() + 1); return isoData(d); };

function prossimoAddebito(carta: Conto, movimenti: Movimento[], oggiIso: string): Omit<AddebitoCarta, 'saldoDopo'> | null {
  if (!carta.giornoAddebito || !carta.giornoChiusura) return null;
  const [a, m] = oggiIso.split('-').map(Number);
  for (let k = 0; k < 3; k++) {
    const data = dataDi(a, m - 1 + k, carta.giornoAddebito);
    if (data < oggiIso) continue;
    const chiusura = dataDi(a, m - 1 + k - (carta.addebitoMeseSuccessivo ? 1 : 0), carta.giornoChiusura);
    const chiuso = chiusura < oggiIso;
    if (!chiuso) return { carta, data, chiusura, importo: Math.max(0, Math.round(-saldoConto(carta, movimenti) * 100) / 100), stimato: true };
    // Estratto conto chiuso: tolgo quanto già versato sulla carta dopo la chiusura (l'addebito registrato in anticipo o il giorno stesso).
    const dovuto = Math.max(0, -saldoConto(carta, movimenti, piuUnGiorno(chiusura)));
    const versato = movimenti.filter((x) => !x.eliminato && x.tipo === 'giroconto' && x.contoDestId === carta.id && x.data > chiusura).reduce((t, x) => t + x.importo, 0);
    const resto = Math.round((dovuto - versato) * 100) / 100;
    if (resto <= 0.005) continue; // già addebitato: guardo il mese dopo
    return { carta, data, chiusura, importo: resto, stimato: false };
  }
  return null;
}

export function coperturaCarte(conti: Conto[], movimenti: Movimento[], oggiIso: string): CoperturaCarte[] {
  const carte = conti.filter((c) => c.attivo && c.tipo === 'carta' && c.contoAddebitoId);
  const perConto = new Map<string, Conto[]>();
  carte.forEach((c) => perConto.set(c.contoAddebitoId!, [...(perConto.get(c.contoAddebitoId!) ?? []), c]));
  const out: CoperturaCarte[] = [];
  for (const [id, cc] of perConto) {
    const conto = conti.find((c) => c.id === id);
    if (!conto) continue;
    const saldo = saldoConto(conto, movimenti);
    const debitoCarte = cc.reduce((t, c) => t + Math.max(0, -saldoConto(c, movimenti)), 0);
    let progressivo = saldo;
    const addebiti = cc.map((c) => prossimoAddebito(c, movimenti, oggiIso)).filter((x): x is Omit<AddebitoCarta, 'saldoDopo'> => !!x && x.importo > 0)
      .sort((x, y) => x.data.localeCompare(y.data))
      .map((x) => { progressivo -= x.importo; return { ...x, saldoDopo: Math.round(progressivo * 100) / 100 }; });
    out.push({ conto, saldo, debitoCarte, netto: Math.round((saldo - debitoCarte) * 100) / 100, addebiti, primoScoperto: addebiti.find((x) => x.saldoDopo < 0) });
  }
  return out;
}

export const dataBreve = (iso: string) => { const d = daIso(iso); return `${d.getDate()} ${MESI_BREVI[d.getMonth()]}`; };

// ---------- Cash Flow (per periodo stipendio) ----------
export const VOCE_CONTRIBUTI = 'Contributi Famiglia';
export const VOCE_COMUNI = 'Spese comuni anticipate';
export const VOCE_INVESTIMENTI = 'Investimenti';
export const VOCE_DISINVESTIMENTI = 'Disinvestimenti';
export const VOCE_ESTINZIONI = 'Estinzioni anticipate';
export const chiavePeriodo = (p: Periodo) => `${p.anno}-${String(p.mese + 1).padStart(2, '0')}`;

export interface RigaCashFlow { voce: string; previsto: number; consuntivo: number; base?: Previsione; straordinarie: Previsione[] }
export interface CashFlow {
  entrate: RigaCashFlow[];
  uscite: RigaCashFlow[];
  // Cassa = conti "Nel Cash Flow" al netto delle carte che vi verranno addebitate (come la cella Q21 dell'Excel).
  contiIniziale: number | null; // saldo dei conti (null se il periodo è prima dei saldi di apertura)
  carteIniziale: number | null; // debito delle carte da addebitare su quei conti
  cassaIniziale: number | null; // conti − carte
  contiFinale: number | null;
  carteFinale: number | null;
  cassaFinale: number | null; // effettiva (a oggi, se il periodo è in corso)
  altriMovimenti: number | null; // giroconti verso conti non liquidi e altre differenze
  totali: { entrateP: number; entrateC: number; usciteP: number; usciteC: number };
  previsioni: Previsione[]; // del periodo, con note e date
}

// Ordine delle voci: come compaiono nelle categorie.
export function vociCashFlow(categorie: Categoria[]) {
  const ord = [...categorie].sort((a, b) => a.ordine - b.ordine);
  const entrate = [...new Set(ord.filter((c) => c.tipo === 'entrata').map((c) => c.voceCashFlow || 'Altre entrate'))];
  const uscite = [...new Set(ord.filter((c) => c.tipo === 'spesa').map((c) => c.voceCashFlow || 'Altre spese')), VOCE_CONTRIBUTI, VOCE_COMUNI];
  return { entrate, uscite };
}

const carteSu = (conti: Conto[], liquidi: Conto[]) => {
  const ids = new Set(liquidi.map((c) => c.id));
  return conti.filter((c) => c.tipo === 'carta' && c.contoAddebitoId && ids.has(c.contoAddebitoId));
};
const debitoCarte = (carte: Conto[], movimenti: Movimento[], finoA: string) => carte.reduce((t, c) => t + Math.max(0, -saldoConto(c, movimenti, finoA)), 0);

/** Rimborsi dei titoli a scadenza in un intervallo: valore dell'ultima valorizzazione (o capitale), sul conto scelto. */
export function rimborsiPrevisti(patrimonio: Posizione[], p: { inizio: string; fine: string }): { pos: Posizione; data: string; importo: number; contoId: string }[] {
  return patrimonio
    .filter((x) => !x.eliminato && !x.chiusa && x.scadenza && x.contoRimborsoId && x.scadenza >= p.inizio && x.scadenza < p.fine)
    .map((x) => ({ pos: x, data: x.scadenza!, importo: Math.round((x.valore ?? x.capitale ?? 0) * 100) / 100, contoId: x.contoRimborsoId! }))
    .filter((x) => x.importo > 0);
}

export function cashFlow(p: Periodo, movimenti: Movimento[], categorie: Categoria[], conti: Conto[], previsioni: Previsione[], oggiIso: string, patrimonio: Posizione[] = []): CashFlow {
  const voceDi = new Map(categorie.map((c) => [c.id, c.voceCashFlow || (c.tipo === 'entrata' ? 'Altre entrate' : 'Altre spese')]));
  const { entrate: ve, uscite: vu } = vociCashFlow(categorie);
  const cons = new Map<string, number>();
  const add = (v: string, x: number) => cons.set(v, (cons.get(v) ?? 0) + x);
  for (const m of nelPeriodo(movimenti, p)) {
    if (m.tipo === 'entrata') add(voceDi.get(m.categoriaId ?? '') ?? 'Altre entrate', m.importo);
    else if (m.tipo === 'spesa') {
      add(voceDi.get(m.categoriaId ?? '') ?? 'Altre spese', m.importo * quotaPersonale(m));
      if (m.comune) add(VOCE_COMUNI, m.importo * (m.quotaComune ?? 1));
    } else if (m.causale === 'contributo_famiglia') add(VOCE_CONTRIBUTI, m.importo);
    else if (m.causale === 'conguaglio_famiglia') add(VOCE_CONTRIBUTI, m.contoId ? m.importo : -m.importo);
    else if (daFamiglia(m)) add(VOCE_CONTRIBUTI, -m.importo);
    else if (m.causale === 'investimento') add(VOCE_INVESTIMENTI, m.importo);
    else if (m.causale === 'disinvestimento') add(VOCE_DISINVESTIMENTI, m.importo);
    else if (m.causale === 'estinzione') add(VOCE_ESTINZIONI, m.importo);
  }
  const k = chiavePeriodo(p);
  const delPeriodo = previsioni.filter((x) => x.periodo === k);
  const prev = new Map<string, number>();
  delPeriodo.forEach((x) => prev.set(x.voce, (prev.get(x.voce) ?? 0) + x.importo));
  // Titoli che scadono nel periodo con un conto di rimborso nel Cash Flow: il rimborso è previsto tra i disinvestimenti.
  const nelCF = new Set(conti.filter((c) => c.liquidita).map((c) => c.id));
  for (const t of rimborsiPrevisti(patrimonio, p)) if (nelCF.has(t.contoId)) prev.set(VOCE_DISINVESTIMENTI, (prev.get(VOCE_DISINVESTIMENTI) ?? 0) + t.importo);
  const righe = (voci: string[], entrata: boolean): RigaCashFlow[] => {
    const extra = entrata ? [VOCE_DISINVESTIMENTI].filter((v) => cons.has(v) || prev.has(v)) : [...new Set([...cons.keys(), ...prev.keys()])].filter((v) => !ve.includes(v) && !vu.includes(v) && v !== VOCE_DISINVESTIMENTI);
    return voci.concat(extra)
      .map((voce) => ({
        voce, previsto: Math.round((prev.get(voce) ?? 0) * 100) / 100, consuntivo: Math.round((cons.get(voce) ?? 0) * 100) / 100,
        base: delPeriodo.find((x) => x.voce === voce && !x.straordinaria),
        straordinarie: delPeriodo.filter((x) => x.voce === voce && x.straordinaria).sort((a, b) => (a.data ?? '9').localeCompare(b.data ?? '9')),
      }))
      .filter((r) => r.previsto !== 0 || r.consuntivo !== 0);
  };
  const entrate = righe(ve, true), uscite = righe(vu, false);
  const somma = (r: RigaCashFlow[], c: 'previsto' | 'consuntivo') => r.reduce((t, x) => t + x[c], 0);
  const totali = { entrateP: somma(entrate, 'previsto'), entrateC: somma(entrate, 'consuntivo'), usciteP: somma(uscite, 'previsto'), usciteC: somma(uscite, 'consuntivo') };

  const liquidi = conti.filter((c) => c.liquidita);
  const carte = carteSu(conti, liquidi);
  const apertura = [...liquidi, ...carte].reduce((max, c) => (c.dataSaldoIniziale > max ? c.dataSaldoIniziale : max), '');
  const out: CashFlow = { entrate, uscite, contiIniziale: null, carteIniziale: null, cassaIniziale: null, contiFinale: null, carteFinale: null, cassaFinale: null, altriMovimenti: null, totali, previsioni: delPeriodo };
  if (liquidi.length && p.inizio >= apertura) {
    // Periodo futuro: la previsione parte dalla situazione di oggi.
    const da = p.inizio <= oggiIso ? p.inizio : piuUnGiorno(oggiIso);
    out.contiIniziale = liquidi.reduce((t, c) => t + saldoConto(c, movimenti, da), 0);
    out.carteIniziale = debitoCarte(carte, movimenti, da);
    out.cassaIniziale = out.contiIniziale - out.carteIniziale;
    if (p.inizio <= oggiIso) {
      const fine = p.fine < oggiIso ? p.fine : piuUnGiorno(oggiIso);
      out.contiFinale = liquidi.reduce((t, c) => t + saldoConto(c, movimenti, fine), 0);
      out.carteFinale = debitoCarte(carte, movimenti, fine);
      out.cassaFinale = out.contiFinale - out.carteFinale;
      out.altriMovimenti = Math.round((out.cassaFinale - out.cassaIniziale - totali.entrateC + totali.usciteC) * 100) / 100;
    }
  }
  return out;
}

// Andamento previsto del saldo dei conti da oggi alla fine del periodo: addebiti delle carte (automatici)
// e previsioni con una data. Lo stipendio senza data si considera accreditato il primo giorno del suo periodo.
export interface EventoCassa { data: string; descrizione: string; importo: number; saldo: number; carta?: boolean }
export function andamentoCassa(p: Periodo, conti: Conto[], movimenti: Movimento[], previsioni: Previsione[], oggiIso: string, categorie: Categoria[], giornoInizio: number) {
  if (p.fine <= oggiIso) return null;
  const liquidi = conti.filter((c) => c.liquidita);
  if (!liquidi.length) return null;
  const eventi: Omit<EventoCassa, 'saldo'>[] = [];
  for (const c of carteSu(conti, liquidi)) {
    let rif = oggiIso;
    for (let i = 0; i < 3; i++) {
      const a = prossimoAddebito(c, movimenti, rif);
      if (!a || a.data >= p.fine) break;
      if (a.importo > 0 && i === 0) eventi.push({ data: a.data, descrizione: `Addebito ${c.nome}${a.stimato ? ' (stima)' : ''}`, importo: -a.importo, carta: true });
      rif = piuUnGiorno(a.data);
    }
  }
  const entrata = new Set(vociCashFlow(categorie).entrate);
  for (const x of previsioni) {
    const data = x.data ?? (x.voce === 'Stipendio' && !x.straordinaria ? periodo(Number(x.periodo.slice(0, 4)), Number(x.periodo.slice(5, 7)) - 1, giornoInizio).inizio : undefined);
    if (!data || data < oggiIso || data >= p.fine) continue;
    eventi.push({ data, descrizione: x.nota ? `${x.voce} · ${x.nota}` : x.voce, importo: entrata.has(x.voce) ? x.importo : -x.importo });
  }
  eventi.sort((a, b) => a.data.localeCompare(b.data) || a.importo - b.importo);
  let saldo = liquidi.reduce((t, c) => t + saldoConto(c, movimenti, piuUnGiorno(oggiIso)), 0);
  const iniziale = saldo;
  const conSaldo = eventi.map((e) => { saldo += e.importo; return { ...e, saldo: Math.round(saldo * 100) / 100 }; });
  const minimo = conSaldo.reduce<EventoCassa | null>((m, e) => (!m || e.saldo < m.saldo ? e : m), null);
  return { iniziale, eventi: conSaldo, minimo };
}

// ---------- Run rate (media mensile degli ultimi 12 mesi chiusi) ----------
export interface RunRate {
  mesi: number;                       // periodi chiusi con dati (al massimo 12)
  perCategoria: Map<string, number>;  // media mensile per sottocategoria di spesa
  perMacro: Map<string, number>;      // media mensile per macro-categoria di spesa
  perVoce: Map<string, number>;       // media mensile per voce di Cash Flow in uscita
  spese: number;                      // media mensile delle spese totali
}

/** Media mensile degli ultimi 12 periodi chiusi (escluso quello in corso). Con meno storia, media sui periodi disponibili. */
export function runRate(movimenti: Movimento[], categorie: Categoria[], conti: Conto[], oggiIso: string, giornoInizio: number): RunRate {
  const vivi = movimenti.filter((m) => !m.eliminato);
  const primo = vivi.reduce((min, m) => (m.data < min ? m.data : min), '9999');
  const corrente = periodoDi(oggiIso, giornoInizio);
  const periodi = Array.from({ length: 12 }, (_, k) => spostaPeriodo(corrente, -(k + 1), giornoInizio)).filter((p) => p.fine > primo);
  const r: RunRate = { mesi: periodi.length, perCategoria: new Map(), perMacro: new Map(), perVoce: new Map(), spese: 0 };
  if (!periodi.length) return r;
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  const macroDi = new Map(categorie.map((c) => [c.id, c.macro]));
  for (const p of periodi) {
    const ce = contoEconomico(nelPeriodo(vivi, p), categorie);
    r.spese += ce.spese;
    ce.perCategoria.forEach((v, id) => {
      const c = categorie.find((x) => x.id === id);
      if (c?.tipo !== 'spesa') return;
      add(r.perCategoria, id, v);
      add(r.perMacro, macroDi.get(id) ?? '', v);
    });
    cashFlow(p, vivi, categorie, conti, [], oggiIso).uscite.forEach((u) => add(r.perVoce, u.voce, u.consuntivo));
  }
  const n = periodi.length;
  for (const m of [r.perCategoria, r.perMacro, r.perVoce]) m.forEach((v, k) => m.set(k, Math.round((v / n) * 100) / 100));
  r.spese = Math.round((r.spese / n) * 100) / 100;
  return r;
}

/** Importo proposto per il budget: media arrotondata per eccesso a 5 € (sotto i 100 €) o a 10 €. */
export const arrotondaProposta = (v: number) => (v <= 0 ? 0 : v < 100 ? Math.ceil(v / 5) * 5 : Math.ceil(v / 10) * 10);

// Struttura del Google Sheet di una contabilità: una scheda per tipo di dato, una riga per record,
// intestazioni fisse in riga 1. Le colonne "di lettura" (nomi di conto e categoria) servono a chi apre
// il foglio a mano o lo esporta in Excel: l'app le scrive ma non le rilegge.
import type { Budget, Categoria, Conto, Impostazioni, Movimento, Nota, Previsione, Ricorrente } from '../data/types';

export type Valore = string | number | boolean | null;
export type Riga = Valore[];

export const COLONNE_MOVIMENTI = [
  'id', 'data', 'tipo', 'importo', 'contoId', 'contoDestId', 'categoriaId', 'causale', 'descrizione', 'note',
  'comune', 'quotaComune', 'statoComune', 'creatoIl', 'modificatoIl', 'eliminato', 'rifBanca', 'testoBanca', 'categoriaFamigliaId', 'contoFamigliaId', 'autore', 'posizioneId', 'conguaglioId',
  // di sola lettura
  'conto', 'contoDestinazione', 'macroCategoria', 'categoria',
] as const;
export const COLONNE_CONTI = [
  'id', 'nome', 'tipo', 'istituto', 'saldoIniziale', 'dataSaldoIniziale', 'ultime4', 'logoUrl', 'contoAddebitoId',
  'giornoChiusura', 'giornoAddebito', 'addebitoMeseSuccessivo', 'liquidita', 'nelPatrimonio', 'attivo', 'ordine', 'colore', 'membro',
] as const;
export const COLONNE_CATEGORIE = ['id', 'tipo', 'macro', 'nome', 'voceCashFlow', 'attiva', 'ordine', 'capitalizzata'] as const;
export const MESI_COLONNE = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
export const COLONNE_BUDGET = ['id', 'anno', 'livello', 'chiave', ...MESI_COLONNE] as const;
export const COLONNE_IMPOSTAZIONI = ['chiave', 'valore'] as const;
export const COLONNE_RICORRENTI = ['id', 'descrizione', 'tipo', 'importo', 'contoId', 'contoDestId', 'categoriaId', 'causale', 'frequenza', 'inizio', 'fine', 'automatica', 'saltate', 'attiva'] as const;
export const COLONNE_NOTE = ['id', 'titolo', 'testo', 'collegamento', 'collegatoA', 'fissata', 'creatoIl', 'modificatoIl', 'eliminato'] as const;
export const COLONNE_PATRIMONIO = ['id', 'nome', 'classe', 'tipo', 'emittente', 'isin', 'piattaforma', 'rischio', 'svincolabile', 'vincolataPer', 'statoStartup', 'capitale', 'valore', 'dataValore', 'storico', 'piano', 'collegataA', 'categoriaRataId', 'separaRateDal', 'rifImport', 'chiusa', 'dataChiusura', 'operazioni', 'scadenza', 'rendimento', 'tassoTipo', 'cedola', 'contoRimborsoId', 'note', 'ordine', 'creatoIl', 'modificatoIl', 'eliminato'] as const;
export const COLONNE_PROPOSTE = ['id', 'ricevutaIl', 'mittente', 'oggetto', 'importo', 'scadenza', 'contabilita', 'categoriaSuggerita', 'contoSuggerito', 'stato', 'movimentoId', 'link'] as const;
export const COLONNE_PREVISIONI = ['id', 'periodo', 'voce', 'importo', 'data', 'nota', 'straordinaria'] as const;

export const SCHEDE = {
  Movimenti: COLONNE_MOVIMENTI as readonly string[],
  Conti: COLONNE_CONTI as readonly string[],
  Categorie: COLONNE_CATEGORIE as readonly string[],
  Budget: COLONNE_BUDGET as readonly string[],
  Impostazioni: COLONNE_IMPOSTAZIONI as readonly string[],
  Previsioni: COLONNE_PREVISIONI as readonly string[],
  Ricorrenti: COLONNE_RICORRENTI as readonly string[],
  Note: COLONNE_NOTE as readonly string[],
  Patrimonio: COLONNE_PATRIMONIO as readonly string[],
  Proposte: COLONNE_PROPOSTE as readonly string[],
};
export type NomeScheda = keyof typeof SCHEDE;

const SOLA_LETTURA = new Set(['conto', 'contoDestinazione', 'macroCategoria', 'categoria']);
const JSON_COL = new Set(['storico', 'piano', 'operazioni']);
// Nota: 'valore' non è qui perché è anche la colonna (testo) delle Impostazioni: il Patrimonio lo converte a parte.
const NUMERICI = new Set(['capitale', 'rendimento', 'importo', 'quotaComune', 'saldoIniziale', 'giornoChiusura', 'giornoAddebito', 'ordine', 'anno', ...MESI_COLONNE]);
const BOOLEANI = new Set(['svincolabile', 'chiusa', 'capitalizzata', 'fissata', 'automatica', 'straordinaria', 'comune', 'eliminato', 'addebitoMeseSuccessivo', 'liquidita', 'nelPatrimonio', 'attivo', 'attiva']);

// ---------- Da riga del foglio a oggetto ----------
function cella(v: unknown, col: string): unknown {
  if (v === '' || v === null || v === undefined) return undefined;
  if (NUMERICI.has(col)) {
    const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : undefined;
  }
  if (JSON_COL.has(col)) { try { return JSON.parse(String(v)); } catch { return undefined; } }
  if (BOOLEANI.has(col)) return v === true || v === 'TRUE' || v === 'true' || v === 'VERO' || v === 1;
  if (col === 'data' || col === 'dataSaldoIniziale' || col === 'inizio' || col === 'fine' || col === 'dataValore' || col === 'dataChiusura' || col === 'separaRateDal' || col === 'scadenza') return dataTesto(v);
  if (col === 'periodo') return typeof v === 'number' ? dataTesto(v).slice(0, 7) : String(v).slice(0, 7);
  return String(v);
}

// Una data scritta a mano nel foglio può arrivare come numero di serie: la riportiamo ad AAAA-MM-GG.
function dataTesto(v: unknown): string {
  if (typeof v === 'number') {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  const it = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return it ? `${it[3]}-${it[2].padStart(2, '0')}-${it[1].padStart(2, '0')}` : s.slice(0, 10);
}

export function righeAOggetti(valori: Valore[][] | undefined): Record<string, unknown>[] {
  if (!valori || valori.length < 2) return [];
  const intestazioni = valori[0].map((h) => String(h ?? '').trim());
  return valori.slice(1).map((riga) => {
    const o: Record<string, unknown> = {};
    intestazioni.forEach((h, i) => {
      if (!h || SOLA_LETTURA.has(h)) return;
      const v = cella(riga[i], h);
      if (v !== undefined) o[h] = v;
    });
    return o;
  });
}

// ---------- Da oggetto a riga del foglio (nell'ordine delle intestazioni presenti) ----------
export function oggettoARiga(o: Record<string, unknown>, intestazioni: readonly string[]): Riga {
  return intestazioni.map((h) => {
    const v = o[h];
    if (v === undefined || v === null) return '';
    if (typeof v === 'number' || typeof v === 'boolean') return v;
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
  });
}

export interface Nomi { conto: Map<string, string>; categoria: Map<string, { nome: string; macro: string }> }

export function movimentoARiga(m: Movimento, intestazioni: readonly string[], nomi: Nomi): Riga {
  const cat = m.categoriaId ? nomi.categoria.get(m.categoriaId) : undefined;
  return oggettoARiga({
    ...m,
    conto: nomi.conto.get(m.contoId) ?? '',
    contoDestinazione: m.contoDestId ? nomi.conto.get(m.contoDestId) ?? '' : '',
    macroCategoria: cat?.macro ?? '',
    categoria: cat?.nome ?? '',
  }, intestazioni);
}

export const budgetARiga = (b: Budget, intestazioni: readonly string[]) =>
  oggettoARiga({ id: b.id, anno: b.anno, livello: b.livello, chiave: b.chiave, ...Object.fromEntries(MESI_COLONNE.map((m, i) => [m, b.mensile[i] ?? 0])) }, intestazioni);

export function rigaABudget(o: Record<string, unknown>): Budget | null {
  if (!o.id || !o.anno || !o.livello || !o.chiave) return null;
  return { id: String(o.id), anno: Number(o.anno), livello: o.livello as Budget['livello'], chiave: String(o.chiave), mensile: MESI_COLONNE.map((m) => Number(o[m] ?? 0)) };
}

export const impostazioniARighe = (imp: Impostazioni): Riga[] => Object.entries(imp).map(([k, v]) => [k, JSON.stringify(v ?? null)]);
export function righeAImpostazioni(righe: Record<string, unknown>[]): Partial<Impostazioni> {
  const out: Record<string, unknown> = {};
  for (const r of righe) {
    if (!r.chiave) continue;
    try { out[String(r.chiave)] = JSON.parse(String(r.valore)); } catch { out[String(r.chiave)] = r.valore; }
  }
  return out as Partial<Impostazioni>;
}

// Validazione minima: righe incomplete (es. scritte a mano a metà) vengono ignorate, non cancellate.
export const movimentoValido = (o: Record<string, unknown>): o is Movimento & Record<string, unknown> =>
  typeof o.id === 'string' && typeof o.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.data) &&
  (o.tipo === 'spesa' || o.tipo === 'entrata' || o.tipo === 'giroconto') && typeof o.importo === 'number' && typeof o.contoId === 'string';
export const contoValido = (o: Record<string, unknown>): o is Conto & Record<string, unknown> => typeof o.id === 'string' && typeof o.nome === 'string' && typeof o.tipo === 'string';
export const categoriaValida = (o: Record<string, unknown>): o is Categoria & Record<string, unknown> => typeof o.id === 'string' && typeof o.nome === 'string' && (o.tipo === 'spesa' || o.tipo === 'entrata');

export const previsioneValida = (o: Record<string, unknown>): o is Previsione & Record<string, unknown> =>
  typeof o.id === 'string' && typeof o.periodo === 'string' && typeof o.voce === 'string' && typeof o.importo === 'number';

export const ricorrenteValida = (o: Record<string, unknown>): o is Ricorrente & Record<string, unknown> =>
  typeof o.id === 'string' && typeof o.descrizione === 'string' && typeof o.importo === 'number' && typeof o.contoId === 'string' && typeof o.inizio === 'string' && typeof o.frequenza === 'string';

export const notaValida = (o: Record<string, unknown>): o is Nota & Record<string, unknown> =>
  typeof o.id === 'string' && typeof o.modificatoIl === 'string' && (typeof o.titolo === 'string' || typeof o.testo === 'string');

export const posizioneValida = (o: Record<string, unknown>): o is import('../data/types').Posizione & Record<string, unknown> =>
  typeof o.id === 'string' && typeof o.nome === 'string' && typeof o.classe === 'string' && typeof o.modificatoIl === 'string';

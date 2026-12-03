// Aggiornamento dei valori del patrimonio da file: posizione titoli (una riga per titolo, con ISIN e valore di mercato)
// oppure andamento di un portafoglio (CSV con data, controvalore e ammontare investito).
import type { Posizione } from '../data/types';
import type { Tabella } from './leggiFile';
import { leggiData, leggiImporto } from './banca';

export interface RigaTitolo { nome: string; isin: string; tipo?: string; quantita?: number; carico?: number; valore: number }
export type FileValori =
  | { tipo: 'titoli'; righe: RigaTitolo[] }
  | { tipo: 'portafoglio'; nome: string; data: string; valore: number; capitale: number };

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export function riconosciValori(t: Tabella, nomeFile: string): FileValori | null {
  // Portafoglio: Data, Controvalore, Ammontare investito.
  const h0 = (t[0] ?? []).map((c) => norm(String(c ?? '')));
  if (h0.includes('controvalore') && h0.some((h) => h.startsWith('ammontare'))) {
    const iD = h0.indexOf('data'), iV = h0.indexOf('controvalore'), iC = h0.findIndex((h) => h.startsWith('ammontare'));
    const righe = t.slice(1).filter((r) => leggiData(r[iD] ?? null));
    const u = righe[righe.length - 1];
    if (!u) return null;
    const base = nomeFile.replace(/\.[a-z]+$/i, '');
    const nome = (/overview-/i.test(base) ? base.replace(/^.*overview-/i, '') : base.includes('_') ? base.slice(base.indexOf('_') + 1) : base).replace(/[_-]+/g, ' ').trim();
    return { tipo: 'portafoglio', nome, data: leggiData(u[iD] ?? null)!, valore: leggiImporto(u[iV] ?? null) ?? 0, capitale: leggiImporto(u[iC] ?? null) ?? 0 };
  }
  // Posizione titoli: intestazione con ISIN e un valore di mercato.
  for (let r = 0; r < Math.min(t.length, 30); r++) {
    const h = (t[r] ?? []).map((c) => norm(String(c ?? '')));
    const iIsin = h.indexOf('isin');
    const iVal = h.findIndex((x) => x.startsWith('valore di mercato') || x === 'controvalore' || x.startsWith('controvalore'));
    if (iIsin < 0 || iVal < 0) continue;
    const iNome = Math.max(0, h.findIndex((x) => x === 'titolo' || x === 'descrizione' || x === 'nome'));
    const iTipo = h.findIndex((x) => x === 'strumento' || x === 'tipo');
    const iQ = h.findIndex((x) => x.startsWith('quantit'));
    const iCar = h.findIndex((x) => x.startsWith('valore di carico'));
    const righe: RigaTitolo[] = [];
    for (const x of t.slice(r + 1)) {
      const isin = String(x[iIsin] ?? '').trim();
      if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin)) continue;
      righe.push({
        nome: String(x[iNome] ?? isin).trim(), isin, tipo: iTipo >= 0 ? String(x[iTipo] ?? '') || undefined : undefined,
        quantita: iQ >= 0 ? leggiImporto(x[iQ] ?? null) ?? undefined : undefined,
        carico: iCar >= 0 ? leggiImporto(x[iCar] ?? null) ?? undefined : undefined,
        valore: Math.round((leggiImporto(x[iVal] ?? null) ?? 0) * 100) / 100,
      });
    }
    if (righe.length) return { tipo: 'titoli', righe };
  }
  return null;
}

export interface Proposta { posizione?: Posizione; nuova?: Omit<Posizione, 'creatoIl' | 'modificatoIl'>; nome: string; prima?: number; dopo: number; capitale?: number }

/** Abbina le righe del file alle posizioni: per ISIN, poi per nome. Le righe senza posizione diventano posizioni nuove. */
export function abbinaTitoli(righe: RigaTitolo[], pos: Posizione[], data: string): { proposte: Proposta[]; mancanti: Posizione[] } {
  const attive = pos.filter((p) => !p.eliminato && !p.chiusa && p.classe === 'investimenti');
  const usate = new Set<string>();
  const proposte: Proposta[] = righe.map((r) => {
    let p = attive.find((x) => !usate.has(x.id) && x.isin === r.isin);
    if (!p) {
      const n = norm(r.nome).split(' ').filter((w) => w.length > 2);
      p = attive.find((x) => !usate.has(x.id) && !x.isin?.length && n.some((w) => norm(`${x.nome} ${x.emittente ?? ''}`).includes(w)))
        ?? attive.find((x) => !usate.has(x.id) && n.length > 0 && norm(`${x.nome} ${x.emittente ?? ''}`).includes(n[0]));
    }
    if (p) { usate.add(p.id); return { posizione: p, nome: p.nome, prima: p.valore, dopo: r.valore, capitale: p.capitale }; }
    const piattaforma = attive.find((x) => x.isin)?.piattaforma;
    return {
      nome: r.nome, dopo: r.valore, capitale: r.carico,
      nuova: { id: `pos-${r.isin.toLowerCase()}`, nome: r.nome, classe: 'investimenti', tipo: r.tipo, isin: r.isin, piattaforma, svincolabile: true, capitale: r.carico ?? r.valore, valore: r.valore, dataValore: data, storico: [{ data, valore: r.valore, capitale: r.carico ?? r.valore }] },
    };
  });
  // Posizioni della stessa piattaforma con ISIN che non compaiono più: forse vendute.
  const piattaforme = new Set(proposte.map((x) => x.posizione?.piattaforma).filter(Boolean));
  const mancanti = attive.filter((p) => p.isin && !usate.has(p.id) && piattaforme.has(p.piattaforma));
  return { proposte, mancanti };
}

export function conValore(p: Posizione, valore: number, data: string, capitale?: number): Posizione {
  const storico = [...(p.storico ?? []).filter((s) => s.data !== data), { data, valore, capitale: capitale ?? p.capitale }].sort((a, b) => a.data.localeCompare(b.data));
  return { ...p, valore, dataValore: data, capitale: capitale ?? p.capitale, storico };
}

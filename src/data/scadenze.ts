// Scadenze: spese ricorrenti e addebiti delle carte da registrare.
// Gli id dei movimenti generati sono fissi (ricorrente + data), così due telefoni non creano doppioni.
import { store, type Stato } from './store';
import type { Conto, Frequenza, Movimento, Ricorrente } from './types';
import { daIso, isoData, oggi, saldoConto, ultimoGiorno } from './calc';

const piuGiorni = (iso: string, n: number) => { const d = daIso(iso); d.setDate(d.getDate() + n); return isoData(d); };
const PASSO: Record<Frequenza, number> = { mensile: 1, bimestrale: 2, trimestrale: 3, semestrale: 6, annuale: 12 };
export const FREQUENZE: { v: Frequenza; t: string }[] = [
  { v: 'mensile', t: 'Ogni mese' }, { v: 'bimestrale', t: 'Ogni 2 mesi' }, { v: 'trimestrale', t: 'Ogni 3 mesi' },
  { v: 'semestrale', t: 'Ogni 6 mesi' }, { v: 'annuale', t: 'Ogni anno' },
];

const spostaMesi = (inizio: string, mesi: number) => {
  const d = daIso(inizio);
  const a = d.getFullYear(), m = d.getMonth() + mesi;
  const t = new Date(a, m, 1);
  return isoData(new Date(t.getFullYear(), t.getMonth(), Math.min(d.getDate(), ultimoGiorno(t.getFullYear(), t.getMonth()))));
};

// Date di scadenza da `inizio` fino a `finoA` (incluso).
export function scadenze(r: Ricorrente, finoA: string): string[] {
  const out: string[] = [];
  for (let k = 0; k < 600; k++) {
    const d = spostaMesi(r.inizio, k * PASSO[r.frequenza]);
    if (d > finoA || (r.fine && d > r.fine)) break;
    out.push(d);
  }
  return out;
}

export const prossimaScadenza = (r: Ricorrente, da: string) => {
  for (let k = 0; k < 600; k++) {
    const d = spostaMesi(r.inizio, k * PASSO[r.frequenza]);
    if (r.fine && d > r.fine) return null;
    if (d >= da) return d;
  }
  return null;
};

export const idRicorrenza = (r: Ricorrente, data: string) => `ric-${r.id}-${data}`;

export function dovute(s: Stato, oggiIso = oggi()) {
  const ids = new Set(s.movimenti.map((m) => m.id)); // anche quelli eliminati: non si ricreano
  const out: { r: Ricorrente; data: string }[] = [];
  for (const r of s.ricorrenti.filter((x) => x.attiva)) {
    const saltate = new Set((r.saltate ?? '').split(',').filter(Boolean));
    // Solo le scadenze degli ultimi 45 giorni: una ricorrente iniziata anni fa non ricrea lo storico.
    const limite = piuGiorni(oggiIso, -45);
    for (const data of scadenze(r, oggiIso)) if (data >= limite && !ids.has(idRicorrenza(r, data)) && !saltate.has(data)) out.push({ r, data });
  }
  return out.sort((a, b) => a.data.localeCompare(b.data));
}

export function movimentoDa(r: Ricorrente, data: string): Omit<Movimento, 'creatoIl' | 'modificatoIl'> {
  return {
    id: idRicorrenza(r, data), data, tipo: r.tipo, importo: r.importo, contoId: r.contoId,
    ...(r.tipo === 'giroconto' ? { contoDestId: r.contoDestId, causale: r.causale } : { categoriaId: r.categoriaId }),
    descrizione: r.descrizione,
  };
}

// Crea i movimenti delle ricorrenti automatiche arrivate a scadenza.
export async function generaAutomatiche() {
  const s = store.get();
  if (!s.pronto) return;
  for (const { r, data } of dovute(s).filter((x) => x.r.automatica)) await store.salvaMovimento(movimentoDa(r, data));
}

export async function confermaRicorrente(r: Ricorrente, data: string) { await store.salvaMovimento(movimentoDa(r, data)); }
export async function saltaRicorrente(r: Ricorrente, data: string) {
  await store.salvaRicorrente({ ...r, saltate: [...(r.saltate ?? '').split(',').filter(Boolean), data].join(',') });
}

// ---------- Addebiti delle carte ----------
export interface AddebitoDovuto { carta: Conto; data: string; chiusura: string; importo: number; id: string }

const dataDelMese = (a: number, m0: number, g: number) => { const t = new Date(a, m0, 1); return isoData(new Date(t.getFullYear(), t.getMonth(), Math.min(g, ultimoGiorno(t.getFullYear(), t.getMonth())))); };

// Addebiti scaduti negli ultimi 40 giorni e non ancora registrati (nessun giroconto verso la carta dopo la chiusura).
export function addebitiDovuti(s: Stato, oggiIso = oggi()): AddebitoDovuto[] {
  const out: AddebitoDovuto[] = [];
  const [a, m] = oggiIso.split('-').map(Number);
  for (const carta of s.conti.filter((c) => c.attivo && c.tipo === 'carta' && c.contoAddebitoId && c.giornoAddebito && c.giornoChiusura)) {
    for (let k = -1; k <= 0; k++) {
      const data = dataDelMese(a, m - 1 + k, carta.giornoAddebito!);
      // Gli addebiti precedenti ai saldi di apertura sono già compresi nei saldi.
      if (data > oggiIso || data < piuGiorni(oggiIso, -40) || data < carta.dataSaldoIniziale) continue;
      const chiusura = dataDelMese(a, m - 1 + k - (carta.addebitoMeseSuccessivo ? 1 : 0), carta.giornoChiusura!);
      const id = `addebito-${carta.id}-${data}`;
      const pagato = s.movimenti.some((x) => x.id === id || (!x.eliminato && x.tipo === 'giroconto' && x.contoDestId === carta.id && x.data > chiusura));
      if (pagato) continue;
      const importo = Math.round(-saldoConto(carta, s.movimenti, piuGiorni(chiusura, 1)) * 100) / 100;
      if (importo > 0) out.push({ carta, data, chiusura, importo, id });
    }
  }
  return out;
}

export async function confermaAddebito(x: AddebitoDovuto, importo = x.importo) {
  await store.salvaMovimento({
    id: x.id, data: x.data, tipo: 'giroconto', importo, contoId: x.carta.contoAddebitoId!, contoDestId: x.carta.id,
    causale: 'addebito_carta', descrizione: `Addebito estratto conto ${x.carta.nome}`,
  });
}

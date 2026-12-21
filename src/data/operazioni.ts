// Operazioni sulle posizioni del Patrimonio collegate ai conti: acquisto/versamento (esce dal conto),
// vendita totale o parziale (entra sul conto), azzeramento per fallimento (nessun movimento).
// I movimenti sono giroconti con causale «investimento» / «disinvestimento»: muovono la liquidità e il
// Cash Flow, non il Bilancio. Il guadagno o la perdita alla chiusura resta nel Patrimonio come «realizzato».
import type { Store } from './store';
import type { Movimento, OperazionePosizione, Posizione } from './types';
import { conValore } from '../importa/valori';

const r2 = (x: number) => Math.round(x * 100) / 100;

export interface DatiOperazione { tipo: OperazionePosizione['tipo']; data: string; importo: number; contoId?: string; totale?: boolean; riduce?: 'rata' | 'durata' }

/** Calcola la posizione dopo l'operazione e il movimento sul conto (se c'è). */
export function applicaOperazione(pos: Posizione, d: DatiOperazione): { posizione: Posizione; movimento?: Omit<Movimento, 'creatoIl' | 'modificatoIl'> } {
  const id = `op-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const prima = { capitale: pos.capitale, valore: pos.valore, dataValore: pos.dataValore, chiusa: pos.chiusa, dataChiusura: pos.dataChiusura, piano: pos.piano };
  const capitale = pos.capitale ?? 0;
  const valore = pos.valore ?? capitale;
  const op: OperazionePosizione = { id, data: d.data, tipo: d.tipo, importo: r2(d.importo), contoId: d.contoId, prima };
  let nuova: Posizione;
  let movimento: Omit<Movimento, 'creatoIl' | 'modificatoIl'> | undefined;

  if (d.tipo === 'estinzione') {
    // Debito: rimborso anticipato di capitale. Esce dal conto (non è una spesa) e il debito scende dello stesso importo.
    nuova = pos.piano
      ? { ...pos, piano: { ...pos.piano, estinzioni: [...(pos.piano.estinzioni ?? []), { data: d.data, importo: r2(d.importo), riduce: d.riduce ?? 'rata' }] } }
      : conValore(pos, r2(Math.max(0, (pos.valore ?? capitale) - d.importo)), d.data, pos.capitale);
    if (d.contoId) movimento = { id: `inv-${id}`, data: d.data, tipo: 'giroconto', importo: r2(d.importo), contoId: d.contoId, causale: 'estinzione', posizioneId: pos.id, descrizione: `Estinzione parziale · ${pos.nome}` };
  } else if (d.tipo === 'acquisto') {
    nuova = conValore({ ...pos, chiusa: false, dataChiusura: undefined }, r2(valore + d.importo), d.data, r2(capitale + d.importo));
    if (d.contoId) movimento = { id: `inv-${id}`, data: d.data, tipo: 'giroconto', importo: r2(d.importo), contoId: d.contoId, causale: 'investimento', posizioneId: pos.id, descrizione: `Investimento · ${pos.nome}` };
  } else if (d.tipo === 'vendita') {
    const quota = d.totale || valore <= 0 ? 1 : Math.min(1, d.importo / valore);
    const capitaleVenduto = r2(capitale * quota);
    op.realizzato = r2(d.importo - capitaleVenduto);
    const chiude = !!d.totale || quota >= 0.999;
    nuova = chiude
      ? { ...conValore(pos, 0, d.data, 0), chiusa: true, dataChiusura: d.data }
      : conValore(pos, r2(Math.max(0, valore - d.importo)), d.data, r2(capitale - capitaleVenduto));
    if (d.contoId) movimento = { id: `inv-${id}`, data: d.data, tipo: 'giroconto', importo: r2(d.importo), contoId: '', contoDestId: d.contoId, causale: 'disinvestimento', posizioneId: pos.id, descrizione: `${chiude ? 'Chiusura' : 'Vendita parziale'} · ${pos.nome}` };
  } else {
    op.importo = 0;
    op.realizzato = r2(-capitale);
    nuova = { ...conValore(pos, 0, d.data, 0), chiusa: true, dataChiusura: d.data, ...(pos.classe === 'startup' ? { statoStartup: 'compromessa' as const } : {}) };
  }
  if (movimento) op.movimentoId = movimento.id;
  nuova = { ...nuova, operazioni: [...(pos.operazioni ?? []), op] };
  return { posizione: nuova, movimento };
}

export async function eseguiOperazione(st: Store, pos: Posizione, d: DatiOperazione) {
  const { posizione, movimento } = applicaOperazione(pos, d);
  if (movimento) await st.salvaMovimento(movimento);
  await st.salvaPosizioni([posizione]);
  return posizione;
}

/** Annulla l'ultima operazione: torna ai valori di prima ed elimina il movimento sul conto. */
export async function annullaUltima(st: Store, pos: Posizione) {
  const ops = pos.operazioni ?? [];
  const ultima = ops[ops.length - 1];
  if (!ultima) return pos;
  const storico = (pos.storico ?? []).filter((s) => s.data !== ultima.data || ultima.prima.dataValore === ultima.data);
  const tornata: Posizione = { ...pos, ...ultima.prima, storico, operazioni: ops.slice(0, -1) };
  if (ultima.movimentoId) {
    const m = st.get().movimenti.find((x) => x.id === ultima.movimentoId);
    if (m) await st.salvaMovimento({ ...m, eliminato: true });
  }
  await st.salvaPosizioni([tornata]);
  return tornata;
}

/** Guadagni e perdite realizzati nell'anno (vendite e azzeramenti). */
export const realizzatoNellAnno = (posizioni: Posizione[], anno: number, classi?: string[]) =>
  r2(posizioni.filter((p) => !p.eliminato && (!classi || classi.includes(p.classe)))
    .flatMap((p) => p.operazioni ?? []).filter((o) => o.data.startsWith(String(anno)) && o.realizzato !== undefined)
    .reduce((t, o) => t + (o.realizzato ?? 0), 0));

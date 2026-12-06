// Collegamenti tra la contabilità Personale e quella di Famiglia:
// - una spesa comune pagata con soldi personali entra nella Famiglia come spesa "anticipata da" chi l'ha pagata;
// - un contributo alla Famiglia (giroconto con causale "Contributo Famiglia") entra come entrata della Famiglia;
// - "Regola i conti" chiude i debiti della Famiglia verso i componenti (rimborso o contributo).
import { storeFamiglia, storePersonale } from './store';
import type { Conto, Movimento } from './types';
import { idContributo } from './defaults';
import { saldoConto } from './calc';
import { famigliaImpostata } from './sync';

const idSpecchio = (m: Movimento) => `pers-${m.id}`;

/** Conto tecnico "Anticipato da …" di un componente della Famiglia. */
export const contoAnticipi = (membroId: string | undefined, conti: Conto[] = storeFamiglia.get().conti) =>
  membroId ? conti.find((c) => c.membro === membroId) : undefined;

/** Conti della Famiglia su cui arrivano i soldi (esclusi quelli tecnici degli anticipi). */
export const contiFamiglia = (conti: Conto[] = storeFamiglia.get().conti) => conti.filter((c) => c.attivo && !c.membro);

export const nomeMembro = (id?: string) => storeFamiglia.get().impostazioni.membri?.find((m) => m.id === id)?.nome ?? '';

/** Movimento della Famiglia che rispecchia un movimento personale (o null se non serve). */
function specchio(m: Movimento): Omit<Movimento, 'creatoIl' | 'modificatoIl'> | null {
  const io = storePersonale.get().impostazioni.membroId;
  const fam = storeFamiglia.get();
  if (!io) return null;
  // Storico caricato da file di avvio (riepiloghi mensili): già presente nella Famiglia o anteriore, non va rispecchiato.
  if (m.id.startsWith('storico-')) return null;
  if (m.tipo === 'spesa' && m.comune) {
    const anticipi = contoAnticipi(io, fam.conti);
    if (!anticipi) return null;
    const cat = fam.categorie.find((c) => c.id === m.categoriaFamigliaId && c.tipo === 'spesa')
      ?? fam.categorie.find((c) => c.tipo === 'spesa' && c.attiva && /altre spese/i.test(c.nome))
      ?? fam.categorie.find((c) => c.tipo === 'spesa' && c.attiva);
    const nomeCat = storePersonale.get().categorie.find((c) => c.id === m.categoriaId)?.nome;
    return {
      id: idSpecchio(m), data: m.data, tipo: 'spesa', importo: Math.round(m.importo * (m.quotaComune ?? 1) * 100) / 100,
      contoId: anticipi.id, categoriaId: cat?.id, descrizione: m.descrizione || nomeCat || 'Spesa comune',
      note: `Anticipata da ${nomeMembro(io)}`,
    };
  }
  if (m.tipo === 'giroconto' && m.causale === 'contributo_famiglia') {
    const conto = fam.conti.find((c) => c.id === m.contoFamigliaId) ?? contiFamiglia(fam.conti)[0];
    if (!conto) return null;
    return {
      id: idSpecchio(m), data: m.data, tipo: 'entrata', importo: m.importo, contoId: conto.id,
      categoriaId: idContributo(io), descrizione: m.descrizione || `Contributo ${nomeMembro(io)}`,
    };
  }
  return null;
}

/** Dopo un salvataggio nella contabilità personale: crea, aggiorna o annulla il movimento collegato nella Famiglia. */
export async function allineaFamiglia(movimenti: Movimento[]) {
  if (!famigliaImpostata()) return;
  const fam = storeFamiglia.get();
  const daSalvare: Omit<Movimento, 'creatoIl' | 'modificatoIl'>[] = [];
  for (const m of movimenti) {
    const esistente = fam.movimenti.find((x) => x.id === idSpecchio(m));
    const nuovo = m.eliminato ? null : specchio(m);
    if (nuovo) {
      const uguale = esistente && !esistente.eliminato && (['data', 'tipo', 'importo', 'contoId', 'categoriaId', 'descrizione'] as const).every((k) => esistente[k] === nuovo[k]);
      if (!uguale) daSalvare.push({ ...nuovo, creatoIl: esistente?.creatoIl } as Omit<Movimento, 'creatoIl' | 'modificatoIl'>);
    } else if (esistente && !esistente.eliminato) {
      daSalvare.push({ ...esistente, eliminato: true });
    }
  }
  if (daSalvare.length) await storeFamiglia.salvaMovimenti(daSalvare);
}

// ---------- Regola i conti ----------
export interface Debito { membroId: string; nome: string; conto: Conto; importo: number }

/** Quanto la Famiglia deve a ciascun componente (saldo negativo dei conti "Anticipato da …"). */
export function debitiFamiglia(): Debito[] {
  const fam = storeFamiglia.get();
  return (fam.impostazioni.membri ?? []).map((m) => {
    const conto = contoAnticipi(m.id, fam.conti);
    return conto ? { membroId: m.id, nome: m.nome, conto, importo: Math.round(-saldoConto(conto, fam.movimenti) * 100) / 100 } : null;
  }).filter((d): d is Debito => !!d && d.importo > 0.004);
}

const oggiIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/**
 * Chiude il debito verso un componente.
 * - "rimborso": la Famiglia paga da un suo conto (giroconto verso il conto anticipi); se il componente sono io, nella
 *   contabilità personale entra il rimborso sul mio conto e le spese comuni passano a "rimborsata".
 * - "contributo": il componente rinuncia al rimborso; nella Famiglia diventa un suo contributo; nella mia
 *   contabilità le spese comuni passano a "contributo" (contano nella riga Contributi Famiglia).
 */
export async function regolaDebito(d: Debito, modo: 'rimborso' | 'contributo', opz: { daContoFamigliaId?: string; versoContoPersonaleId?: string } = {}) {
  const data = oggiIso();
  const id = `regola-${Date.now().toString(36)}`;
  if (modo === 'rimborso') {
    if (!opz.daContoFamigliaId) throw new Error('Scegli il conto della Famiglia da cui parte il rimborso');
    await storeFamiglia.salvaMovimento({ id, data, tipo: 'giroconto', importo: d.importo, contoId: opz.daContoFamigliaId, contoDestId: d.conto.id, causale: 'altro', descrizione: `Rimborso a ${d.nome}` });
  } else {
    await storeFamiglia.salvaMovimento({ id, data, tipo: 'entrata', importo: d.importo, contoId: d.conto.id, categoriaId: idContributo(d.membroId), descrizione: `Spese anticipate da ${d.nome} lasciate come contributo` });
  }
  // La mia parte nella contabilità personale.
  const pers = storePersonale.get();
  if (pers.impostazioni.membroId !== d.membroId) return;
  const aperte = pers.movimenti.filter((m) => !m.eliminato && m.tipo === 'spesa' && m.comune && m.statoComune !== 'rimborsata' && m.statoComune !== 'contributo');
  if (modo === 'rimborso') {
    const comune = pers.conti.find((c) => c.id === 'c-comune') ?? pers.conti.find((c) => /famiglia|comune/i.test(c.nome));
    if (comune && opz.versoContoPersonaleId) {
      await storePersonale.salvaMovimento({ id: `${id}-p`, data, tipo: 'giroconto', importo: d.importo, contoId: comune.id, contoDestId: opz.versoContoPersonaleId, causale: 'altro', descrizione: 'Rimborso spese comuni dalla Famiglia' });
    }
  }
  if (aperte.length) await storePersonale.salvaMovimenti(aperte.map((m) => ({ ...m, statoComune: modo === 'rimborso' ? 'rimborsata' : 'contributo' })));
}

// ---------- Possibili doppioni nella Famiglia ----------
// Stessa spesa registrata due volte (es. una bolletta confermata da entrambi): stesso importo, date entro 7 giorni.
export const chiaveCoppia = (a: string, b: string) => [a, b].sort().join('|');
const giorniTra = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;

export function possibiliDoppioni(movimenti: Movimento[], nonDoppioni: string[] = []): [Movimento, Movimento][] {
  const ignora = new Set(nonDoppioni);
  const perImporto = new Map<number, Movimento[]>();
  for (const m of movimenti) {
    if (m.eliminato || m.tipo !== 'spesa' || m.importo <= 0) continue;
    const k = Math.round(m.importo * 100);
    perImporto.set(k, [...(perImporto.get(k) ?? []), m]);
  }
  const out: [Movimento, Movimento][] = [];
  for (const lista of perImporto.values()) {
    if (lista.length < 2) continue;
    lista.sort((a, b) => a.data.localeCompare(b.data));
    for (let i = 0; i < lista.length; i++) for (let j = i + 1; j < lista.length; j++) {
      if (giorniTra(lista[i].data, lista[j].data) > 7) break;
      if (!ignora.has(chiaveCoppia(lista[i].id, lista[j].id))) out.push([lista[i], lista[j]]);
    }
  }
  return out.sort((a, b) => b[0].data.localeCompare(a[0].data));
}

/** Spese della Famiglia che potrebbero essere la stessa di quella che sto per registrare. */
export function giaInFamiglia(importo: number, data: string, escludi: string[] = []): Movimento[] {
  const k = Math.round(importo * 100);
  return storeFamiglia.get().movimenti.filter((m) => !m.eliminato && m.tipo === 'spesa' && Math.round(m.importo * 100) === k
    && giorniTra(m.data, data) <= 7 && !escludi.includes(m.id));
}

/** Chi l'ha registrata: dal campo autore o, per le spese anticipate, dal conto "Anticipato da…". */
export function autoreDi(m: Movimento): string | undefined {
  const fam = storeFamiglia.get();
  const membri = fam.impostazioni.membri ?? [];
  const id = m.autore ?? fam.conti.find((c) => c.id === m.contoId)?.membro;
  return membri.find((x) => x.id === id)?.nome;
}

/** Il movimento della Famiglia è la copia di una mia spesa comune: va eliminata quella originale. */
export const originaleMio = (m: Movimento) => (m.id.startsWith('pers-') ? storePersonale.get().movimenti.find((x) => `pers-${x.id}` === m.id && !x.eliminato) : undefined);

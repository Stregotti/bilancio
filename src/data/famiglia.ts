// Collegamenti tra la contabilità Personale e quella di Famiglia:
// - una spesa comune pagata con soldi personali entra nella Famiglia come spesa "anticipata da" chi l'ha pagata;
// - un contributo alla Famiglia (giroconto con causale "Contributo Famiglia") entra come entrata della Famiglia;
// - "Regola i conti" chiude i debiti della Famiglia verso i componenti (rimborso o contributo).
import { storeFamiglia, storePersonale } from './store';
import type { Categoria, Conto, Movimento } from './types';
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

/**
 * Conto della Famiglia su cui arriva un mio contributo. Se non l'ho scelto (es. giroconto da estratto conto o ricorrente):
 * il conto nominato nel testo del movimento (es. «Conto casa»), altrimenti quello del contributo precedente simile
 * (stesso conto di partenza e stessa descrizione o stesso importo), altrimenti il primo conto della Famiglia.
 */
export function contoFamigliaPerContributo(m: Movimento): string | undefined {
  const conti = contiFamiglia();
  if (m.contoFamigliaId && conti.some((c) => c.id === m.contoFamigliaId)) return m.contoFamigliaId;
  const liquidi = conti.filter((c) => c.tipo !== 'temporaneo' && c.tipo !== 'carta');
  const parole = (n: string) => n.toLowerCase().split(/[^a-z0-9àèéìòù]+/).filter((p) => p.length >= 3 && !['conto', 'famiglia', 'comune', 'corrente', 'banca'].includes(p));
  const testo = new Set(parole(`${m.descrizione ?? ''} ${m.testoBanca ?? ''}`));
  const perNome = liquidi.find((c) => parole(c.nome).some((p) => testo.has(p)));
  if (perNome) return perNome.id;
  const prec = storePersonale.get().movimenti
    .filter((x) => !x.eliminato && x.id !== m.id && x.causale === 'contributo_famiglia' && x.contoFamigliaId && conti.some((c) => c.id === x.contoFamigliaId) && x.contoId === m.contoId)
    .sort((a, b) => b.data.localeCompare(a.data));
  const simile = prec.find((x) => (x.descrizione && x.descrizione === m.descrizione) || Math.abs(x.importo - m.importo) < 0.005) ?? prec[0];
  return simile?.contoFamigliaId ?? (liquidi[0] ?? conti[0])?.id;
}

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
  // Bonifico ricevuto da un conto della Famiglia, registrato nel Personale: nella Famiglia esce da quel conto.
  if (m.tipo === 'giroconto' && !m.contoId && !m.conguaglioId && m.contoFamigliaId && (m.causale === 'rimborso_componente' || m.causale === 'restituzione_contributo')) {
    const da = fam.conti.find((c) => c.id === m.contoFamigliaId);
    if (!da) return null;
    if (m.causale === 'rimborso_componente') {
      const ant = contoAnticipi(io, fam.conti);
      if (!ant) return null;
      return { id: idSpecchio(m), data: m.data, tipo: 'giroconto', importo: m.importo, contoId: da.id, contoDestId: ant.id, causale: 'rimborso_componente', descrizione: m.descrizione || `Rimborso spese anticipate a ${nomeMembro(io)}` };
    }
    return { id: idSpecchio(m), data: m.data, tipo: 'entrata', importo: -Math.abs(m.importo), contoId: da.id, categoriaId: idContributo(io), causale: 'restituzione_contributo', descrizione: m.descrizione || `Restituzione contributo a ${nomeMembro(io)}` };
  }
  if (m.tipo === 'giroconto' && m.causale === 'contributo_famiglia' && !m.conguaglioId) {
    const conto = fam.conti.find((c) => c.id === contoFamigliaPerContributo(m));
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
      const uguale = esistente && !esistente.eliminato && (['data', 'tipo', 'importo', 'contoId', 'contoDestId', 'categoriaId', 'descrizione', 'causale'] as const).every((k) => esistente[k] === nuovo[k]);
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

// ---------- Saldo tra i componenti (stile Tricount) ----------
// Le spese anticipate e non rimborsate dal conto comune si dividono secondo le quote (default in parti uguali):
// chi ha anticipato più della sua quota ha un credito verso l'altro. La differenza resta aperta finché non la
// chiudete con un bonifico di conguaglio (giroconto «conguaglio» tra i conti «Anticipato da…» della Famiglia).
export interface RigaSaldo { membroId: string; nome: string; anticipato: number; quota: number; dovuto: number; credito: number }
export interface SaldoTraVoi { righe: RigaSaldo[]; totale: number; da?: RigaSaldo; a?: RigaSaldo; importo: number; soglia: number }
const r2 = (x: number) => Math.round(x * 100) / 100;

export function quoteFamiglia(): Map<string, number> {
  const imp = storeFamiglia.get().impostazioni;
  const membri = imp.membri ?? [];
  const q = new Map(membri.map((m) => [m.id, imp.quote?.[m.id] ?? 1 / Math.max(1, membri.length)]));
  const tot = [...q.values()].reduce((t, x) => t + x, 0) || 1;
  q.forEach((v, k) => q.set(k, v / tot));
  return q;
}

export function saldoTraVoi(): SaldoTraVoi {
  const fam = storeFamiglia.get();
  const quote = quoteFamiglia();
  const righe0 = (fam.impostazioni.membri ?? []).map((m) => {
    const conto = contoAnticipi(m.id, fam.conti);
    return { membroId: m.id, nome: m.nome, anticipato: conto ? r2(-saldoConto(conto, fam.movimenti)) : 0, quota: quote.get(m.id) ?? 0 };
  });
  const totale = r2(righe0.reduce((t, r) => t + r.anticipato, 0));
  const righe = righe0.map((r) => ({ ...r, dovuto: r2(totale * r.quota), credito: r2(r.anticipato - totale * r.quota) }));
  const a = [...righe].sort((x, y) => y.credito - x.credito)[0];
  const da = [...righe].sort((x, y) => x.credito - y.credito)[0];
  const importo = righe.length >= 2 && a && da && a !== da ? r2(Math.min(a.credito, -da.credito)) : 0;
  return { righe, totale, importo: importo > 0.004 ? importo : 0, a: importo > 0.004 ? a : undefined, da: importo > 0.004 ? da : undefined, soglia: fam.impostazioni.sogliaConguaglio ?? 500 };
}

/**
 * Registra il bonifico di conguaglio tra i componenti: nella Famiglia sposta l'importo tra i conti «Anticipato da…»;
 * nella mia contabilità esce (se pago io) o entra (se ricevo io) sul conto scelto. L'altro componente lo trova
 * in Da fare e lo registra sul suo conto.
 */
export async function registraConguaglio(da: string, a: string, importo: number, contoPersonaleId: string | undefined, data = oggiIso()) {
  const fam = storeFamiglia.get();
  const cDa = contoAnticipi(da, fam.conti), cA = contoAnticipi(a, fam.conti);
  if (!cDa || !cA) throw new Error('Mancano i conti «Anticipato da…» della Famiglia');
  const nome = (id: string) => fam.impostazioni.membri?.find((m) => m.id === id)?.nome ?? '';
  const id = `conguaglio-${Date.now().toString(36)}`;
  await storeFamiglia.salvaMovimento({ id, data, tipo: 'giroconto', importo: r2(importo), contoId: cDa.id, contoDestId: cA.id, causale: 'conguaglio', descrizione: `Conguaglio: ${nome(da)} → ${nome(a)}` });
  await registraMioConguaglio({ id, data, importo: r2(importo), contoId: cDa.id, contoDestId: cA.id } as Movimento, contoPersonaleId);
}

/** La mia parte di un conguaglio già registrato nella Famiglia (bonifico in uscita o in entrata sul mio conto). */
export async function registraMioConguaglio(m: Movimento, contoPersonaleId: string | undefined) {
  if (m.causale === 'rimborso_componente' || m.causale === 'restituzione_contributo' || m.causale === 'contributo_componente') return registraDallaFamiglia(m, contoPersonaleId);
  const pers = storePersonale.get();
  const fam = storeFamiglia.get();
  const io = pers.impostazioni.membroId;
  if (!io || !contoPersonaleId) return;
  const mioConto = contoAnticipi(io, fam.conti)?.id;
  const pago = m.contoId === mioConto, ricevo = m.contoDestId === mioConto;
  if (!pago && !ricevo) return;
  const altro = fam.conti.find((c) => c.id === (pago ? m.contoDestId : m.contoId))?.membro;
  const nomeAltro = fam.impostazioni.membri?.find((x) => x.id === altro)?.nome ?? "l'altro componente";
  await storePersonale.salvaMovimento({
    id: `${m.id}-p`, data: m.data, tipo: 'giroconto', importo: m.importo, causale: 'conguaglio_famiglia', conguaglioId: m.id,
    ...(pago ? { contoId: contoPersonaleId, descrizione: `Conguaglio spese di Famiglia a ${nomeAltro}` } : { contoId: '', contoDestId: contoPersonaleId, descrizione: `Conguaglio spese di Famiglia da ${nomeAltro}` }),
  });
}

/** Conguagli registrati nella Famiglia dall'altro componente che riguardano me e non sono ancora sul mio conto. */
export function conguagliDaRegistrare(): Movimento[] {
  const pers = storePersonale.get();
  const fam = storeFamiglia.get();
  const io = pers.impostazioni.membroId;
  const mioConto = io ? contoAnticipi(io, fam.conti)?.id : undefined;
  if (!io || !mioConto) return [];
  const fatti = new Set(pers.movimenti.filter((m) => m.conguaglioId && !m.eliminato).map((m) => m.conguaglioId));
  // «pers-…»: specchi dei miei movimenti personali, già registrati da me.
  return fam.movimenti.filter((m) => !m.eliminato && !fatti.has(m.id) && !m.id.startsWith('pers-') && (
    (m.causale === 'conguaglio' && (m.contoId === mioConto || m.contoDestId === mioConto)) || componenteDi(m) === io));
}

// ---------- Bonifico dalla Famiglia a un componente ----------
// «rimborso»: la Famiglia rimborsa spese anticipate (giroconto verso il conto «Anticipato da…»: cala il credito nel Saldo tra voi).
// «restituzione»: la Famiglia restituisce contributi (entrata negativa sul contributo del componente).
// Nella contabilità personale del componente entra un giroconto «dalla_famiglia» sul suo conto (contributo netto più basso).
export type VersoComponente = 'rimborso' | 'restituzione';

/** Il componente che riceve un bonifico dalla Famiglia (o undefined se il movimento non lo è). */
export function componenteDi(m: Movimento): string | undefined {
  const fam = storeFamiglia.get();
  if (m.causale === 'rimborso_componente') return fam.conti.find((c) => c.id === m.contoDestId)?.membro;
  if (m.causale === 'restituzione_contributo' || m.causale === 'contributo_componente') return fam.impostazioni.membri?.find((x) => idContributo(x.id) === m.categoriaId)?.id;
  return undefined;
}

export async function bonificoAComponente(o: { membroId: string; modo: VersoComponente; daContoId: string; importo: number; data: string; descrizione?: string; contoPersonaleId?: string; id?: string; creatoIl?: string }) {
  const fam = storeFamiglia.get();
  const nome = nomeMembro(o.membroId);
  const id = o.id ?? `bonifico-${Date.now().toString(36)}`;
  const importo = r2(Math.abs(o.importo));
  let mov: Omit<Movimento, 'creatoIl' | 'modificatoIl'>;
  if (o.modo === 'rimborso') {
    const ant = contoAnticipi(o.membroId, fam.conti);
    if (!ant) throw new Error(`Manca il conto «Anticipato da ${nome}» della Famiglia`);
    mov = { id, data: o.data, tipo: 'giroconto', importo, contoId: o.daContoId, contoDestId: ant.id, causale: 'rimborso_componente', descrizione: o.descrizione || `Rimborso spese anticipate a ${nome}` };
  } else {
    mov = { id, data: o.data, tipo: 'entrata', importo: -importo, contoId: o.daContoId, categoriaId: idContributo(o.membroId), causale: 'restituzione_contributo', descrizione: o.descrizione || `Restituzione contributo a ${nome}` };
  }
  await storeFamiglia.salvaMovimento({ ...mov, creatoIl: o.creatoIl } as Movimento);
  if (o.membroId === storePersonale.get().impostazioni.membroId && o.contoPersonaleId) await registraDallaFamiglia({ ...mov } as Movimento, o.contoPersonaleId);
  return id;
}

/** La mia parte di un bonifico ricevuto dalla Famiglia: entra sul mio conto. */
export async function registraDallaFamiglia(m: Movimento, contoPersonaleId: string | undefined) {
  if (!contoPersonaleId) return;
  const prima = storePersonale.get().movimenti.find((x) => x.id === `${m.id}-p`);
  if (m.causale === 'contributo_componente') {
    // Contributo registrato nella Famiglia: esce dal mio conto (non si rispecchia di nuovo: ha conguaglioId).
    await storePersonale.salvaMovimento({ id: `${m.id}-p`, creatoIl: prima?.creatoIl, data: m.data, tipo: 'giroconto', importo: r2(Math.abs(m.importo)), contoId: contoPersonaleId,
      causale: 'contributo_famiglia', contoFamigliaId: m.contoId, conguaglioId: m.id, descrizione: m.descrizione || 'Contributo alla Famiglia' } as Movimento);
    return;
  }
  await storePersonale.salvaMovimento({
    id: `${m.id}-p`, creatoIl: prima?.creatoIl, data: m.data, tipo: 'giroconto', importo: r2(Math.abs(m.importo)), contoId: '', contoDestId: contoPersonaleId,
    causale: 'dalla_famiglia', conguaglioId: m.id,
    descrizione: m.causale === 'rimborso_componente' ? 'Rimborso spese anticipate dalla Famiglia' : 'Restituzione contributo dalla Famiglia',
  } as Movimento);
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

// ---------- Categoria della Famiglia proposta per una spesa comune ----------

const CHIAVE_ABBINAMENTI = 'bilancio-abbinamenti-categorie';
const PAROLE_VUOTE = new Set(['e', 'di', 'del', 'della', 'la', 'il', 'lo', 'le', 'per', 'a', 'da', 'in']);
// Nomi diversi per la stessa cosa (le bollette di casa sono «Utenze»).
const SINONIMI: Record<string, string> = { elettricita: 'utenze', luce: 'utenze', gas: 'utenze', acqua: 'utenze', internet: 'utenze', telefono: 'utenze', condominio: 'condominiali' };
const paroleDi = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter((p) => p && !PAROLE_VUOTE.has(p)).map((p) => SINONIMI[p] ?? p);
const generica = (nome: string) => /^(altro|altre|altri)\b/i.test(nome.trim());

function abbinamenti(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(CHIAVE_ABBINAMENTI) || '{}'); } catch { return {}; }
}

/** Ricorda la categoria della Famiglia scelta per una mia categoria (la prossima volta viene proposta questa). */
export function ricordaAbbinamento(categoriaPersonaleId: string, categoriaFamigliaId: string) {
  try { localStorage.setItem(CHIAVE_ABBINAMENTI, JSON.stringify({ ...abbinamenti(), [categoriaPersonaleId]: categoriaFamigliaId })); } catch { /* non indispensabile */ }
}

/** Stessa radice (es. «arredo» / «arredamento»): almeno 5 lettere iniziali uguali e quasi tutta la parola più corta. */
function radiceComune(x: string, y: string) {
  let n = 0;
  while (n < x.length && n < y.length && x[n] === y[n]) n++;
  return n >= 5 && n / Math.min(x.length, y.length) >= 0.8;
}

/** Quanto due nomi di categoria si somigliano: parole uguali o abbreviate (es. «Sp. Cond.» ~ «Spese condominiali»). */
export function somiglianza(a: string, b: string): number {
  if (a.trim().toLowerCase() === b.trim().toLowerCase()) return 100;
  const pa = paroleDi(a), pb = paroleDi(b);
  let lunghe = 0, corte = 0;
  for (const x of pa) {
    const ok = pb.some((y) => (x.length >= 2 && y.startsWith(x)) || (y.length >= 3 && x.startsWith(y)) || radiceComune(x, y));
    if (ok) { if (x.length >= 3) lunghe++; else corte++; }
  }
  if (!lunghe) return 0; // una sola sigla breve (es. «Sp.») non basta
  return (lunghe + corte) * 10 - Math.abs(pb.length - pa.length);
}

/** Categoria della Famiglia da proporre per una spesa comune: quella già usata per la mia categoria, altrimenti quella con il nome più simile. */
export function categoriaFamigliaProposta(categoriaPersonale: Categoria | undefined, categorieFamiglia: Categoria[]): string {
  if (!categoriaPersonale) return '';
  const spese = categorieFamiglia.filter((c) => c.tipo === 'spesa' && c.attiva);
  const ricordata = abbinamenti()[categoriaPersonale.id];
  if (ricordata && spese.some((c) => c.id === ricordata)) return ricordata;
  if (generica(categoriaPersonale.nome)) return '';
  let migliore = '', punti = 0;
  for (const c of spese) {
    if (generica(c.nome)) continue;
    const v = somiglianza(categoriaPersonale.nome, c.nome);
    if (v > punti) { punti = v; migliore = c.id; }
  }
  return migliore;
}

// ---------- Conti dell'altra contabilità nei moduli ----------
// Nei moduli (movimento, ricorrente, estratto conto) i conti della Famiglia compaiono come «f:<id>» nella contabilità
// personale, e i componenti come «membro:<id>» nella Famiglia. Prima del salvataggio diventano movimenti normali.
export const PREFISSO_FAMIGLIA = 'f:';
export const PREFISSO_MEMBRO = 'membro:';

/** Personale. Verso un conto della Famiglia = contributo; da un conto della Famiglia = rimborso o restituzione ricevuti. */
export function normalizzaPersonale<T extends Partial<Movimento>>(m: T): T {
  if (m.tipo !== 'giroconto') return m;
  if (m.contoDestId?.startsWith(PREFISSO_FAMIGLIA)) {
    return { ...m, contoDestId: undefined, contoFamigliaId: m.contoDestId.slice(2), causale: 'contributo_famiglia' };
  }
  if (m.contoId?.startsWith(PREFISSO_FAMIGLIA)) {
    return { ...m, contoId: '', contoFamigliaId: m.contoId.slice(2), causale: m.causale === 'rimborso_componente' ? 'rimborso_componente' : 'restituzione_contributo' };
  }
  return m;
}

/** Famiglia. Verso il conto personale di un componente: rimborso di spese anticipate o restituzione di contributi. */
export function normalizzaFamiglia<T extends Partial<Movimento>>(m: T): T {
  if (m.tipo === 'giroconto' && m.contoId?.startsWith(PREFISSO_MEMBRO) && m.contoDestId && !m.contoDestId.startsWith(PREFISSO_MEMBRO)) {
    // Dal conto personale di un componente a un conto della Famiglia: è un suo contributo.
    const membro = m.contoId.slice(PREFISSO_MEMBRO.length);
    return { ...m, tipo: 'entrata', contoId: m.contoDestId, contoDestId: undefined, categoriaId: idContributo(membro), causale: 'contributo_componente', descrizione: m.descrizione || `Contributo ${nomeMembro(membro)}` };
  }
  if (m.tipo !== 'giroconto' || !m.contoDestId?.startsWith(PREFISSO_MEMBRO)) return m;
  const membro = m.contoDestId.slice(PREFISSO_MEMBRO.length);
  const nome = nomeMembro(membro);
  if (m.causale === 'rimborso_componente') {
    const ant = contoAnticipi(membro, storeFamiglia.get().conti);
    return { ...m, contoDestId: ant?.id, descrizione: m.descrizione || `Rimborso spese anticipate a ${nome}` };
  }
  return { ...m, tipo: 'entrata', importo: -Math.abs(m.importo ?? 0), contoDestId: undefined, categoriaId: idContributo(membro), causale: 'restituzione_contributo', descrizione: m.descrizione || `Restituzione contributo a ${nome}` };
}

/** Per i moduli: il valore «Da» / «A» di un movimento già salvato, con i conti dell'altra contabilità. */
export function contiNelModulo(m: Movimento, contabilita: 'personale' | 'famiglia'): { da: string; a: string } {
  if (contabilita === 'personale' && m.tipo === 'giroconto' && m.contoFamigliaId) {
    if (m.causale === 'contributo_famiglia' && !m.contoDestId) return { da: m.contoId, a: PREFISSO_FAMIGLIA + m.contoFamigliaId };
    if (!m.contoId && !m.conguaglioId && (m.causale === 'rimborso_componente' || m.causale === 'restituzione_contributo')) return { da: PREFISSO_FAMIGLIA + m.contoFamigliaId, a: m.contoDestId ?? '' };
  }
  if (contabilita === 'famiglia') {
    const membro = componenteDi(m);
    if (membro && m.causale === 'contributo_componente') return { da: PREFISSO_MEMBRO + membro, a: m.contoId };
    if (membro) return { da: m.contoId, a: PREFISSO_MEMBRO + membro };
  }
  return { da: m.contoId, a: m.contoDestId ?? '' };
}

// Sincronizzazione tra il telefono e il Google Sheet della contabilità personale.
// Il telefono lavora sempre sulla sua copia (anche offline); la sincronizzazione parte all'apertura,
// quando l'app torna in primo piano e qualche secondo dopo ogni modifica.
import { useSyncExternalStore } from 'react';
import { store, storeFamiglia, storePersonale, type Meta, type NomeContabilita, type Store } from './store';
import type { Budget, Categoria, Conto, Impostazioni, Movimento, Nota, Posizione, Previsione, Proposta, Ricorrente } from './types';
import { IMPOSTAZIONI_DEFAULT } from './types';
import { COLORI_CONTO } from './defaults';
import { accedi, esci, googleConfigurato, tokenValido, TokenScaduto } from '../google/auth';
import { aggiungiRighe, assicuraSchede, caricaSuDrive, creaFoglio, esisteExport, leggiSchede, riscriviScheda, scriviIntervalli, trovaFoglio } from '../google/foglio';
import {
  SCHEDE, budgetARiga, categoriaValida, contoValido, impostazioniARighe, movimentoARiga, movimentoValido, oggettoARiga,
  notaValida, posizioneValida, previsioneValida, ricorrenteValida, righeAImpostazioni, righeAOggetti, rigaABudget, type NomeScheda, type Nomi, type Valore,
} from '../google/schema';
import { confrontaRaccolta, unisciMovimenti } from './unione';

const TITOLI: Record<NomeContabilita, string> = { personale: 'Bilancio — Personale', famiglia: 'Bilancio — Famiglia' };
// La Famiglia si sincronizza solo dopo essere stata impostata (conti o movimenti presenti).
// (Su un altro telefono basta sapere dalla contabilità personale che la Famiglia esiste: i dati arrivano dal suo foglio.)
export const famigliaImpostata = () => { const f = storeFamiglia.get(); return f.pronto && (f.conti.length > 0 || f.movimenti.length > 0 || !!storePersonale.get().impostazioni.membroId); };

export type FaseSync = 'non-configurato' | 'scollegato' | 'serve-accesso' | 'in-corso' | 'ok' | 'offline' | 'errore';
interface StatoSync { fase: FaseSync; messaggio?: string }

let stato: StatoSync = { fase: 'scollegato' };
const ascoltatori = new Set<() => void>();
const imposta = (s: StatoSync) => { stato = s; ascoltatori.forEach((f) => f()); };
export const useSync = () => useSyncExternalStore((f) => { ascoltatori.add(f); return () => ascoltatori.delete(f); }, () => stato);

// Modifiche locali non ancora inviate al foglio.
export function inSospeso(): number {
  const s = store.get();
  const da = s.drive.ultimaSync ?? '';
  const mov = s.daInviare.length;
  const altre = (Object.values(s.meta) as (string | undefined)[]).filter((t) => t && t > da).length;
  return mov + altre;
}

let inCorso: Promise<void> | null = null;
let timer: number | undefined;

export function avviaSincronizzazioneAutomatica() {
  const aggiornaFase = () => {
    const s = storePersonale.get();
    if (!googleConfigurato()) imposta({ fase: 'non-configurato' });
    else if (!s.drive.collegato) imposta({ fase: 'scollegato' });
    else if (!tokenValido()) imposta({ fase: 'serve-accesso', messaggio: 'Tocca "Riconnetti" per sincronizzare con Google Drive' });
  };
  const prova = () => {
    aggiornaFase();
    if (storePersonale.get().drive.collegato && tokenValido()) sincronizza().catch(() => {});
  };
  // Dopo una modifica (in una qualsiasi contabilità): aspetta qualche secondo per raggruppare più inserimenti.
  const dopoModifica = () => { window.clearTimeout(timer); timer = window.setTimeout(prova, 4000); };
  storePersonale.onModifica = dopoModifica;
  storeFamiglia.onModifica = dopoModifica;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') prova(); });
  window.addEventListener('online', prova);
  const attendiPronto = () => (storePersonale.get().pronto && storeFamiglia.get().pronto ? prova() : window.setTimeout(attendiPronto, 200));
  attendiPronto();
}

// Collegamento (o riconnessione) a Google: va chiamata dal tocco di un pulsante.
export async function collega(primaVolta: boolean) {
  try {
    imposta({ fase: 'in-corso', messaggio: 'Accesso a Google…' });
    await accedi(primaVolta);
    await storePersonale.salvaDrive({ collegato: true });
    await storeFamiglia.salvaDrive({ collegato: true });
    await sincronizza();
  } catch (e) {
    imposta({ fase: 'errore', messaggio: (e as Error).message });
  }
}

export async function scollega() {
  esci();
  await storePersonale.salvaDrive({ collegato: false });
  await storeFamiglia.salvaDrive({ collegato: false });
  imposta({ fase: 'scollegato' });
}

let ancora = false;
export function sincronizza(): Promise<void> {
  if (inCorso) { ancora = true; return inCorso; }
  inCorso = esegui().finally(() => {
    inCorso = null;
    // Modifiche arrivate durante la sincronizzazione: un altro giro.
    if (ancora) { ancora = false; window.setTimeout(() => sincronizza().catch(() => {}), 500); }
  });
  return inCorso;
}

async function esegui() {
  if (!navigator.onLine) { imposta({ fase: 'offline', messaggio: 'Offline: i dati restano sul telefono e si sincronizzano appena torna la rete' }); return; }
  imposta({ fase: 'in-corso', messaggio: 'Sincronizzazione…' });
  try {
    await sincronizzaContabilita(storePersonale);
    if (famigliaImpostata()) {
      if (!storeFamiglia.get().drive.collegato) await storeFamiglia.salvaDrive({ collegato: true });
      await sincronizzaContabilita(storeFamiglia);
    }
    imposta({ fase: 'ok', messaggio: `Sincronizzato alle ${new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` });
  } catch (e) {
    if (e instanceof TokenScaduto) imposta({ fase: 'serve-accesso', messaggio: e.message });
    else if (!navigator.onLine) imposta({ fase: 'offline', messaggio: 'Offline: riprovo appena torna la rete' });
    else imposta({ fase: 'errore', messaggio: (e as Error).message });
    throw e;
  }
}

/** Collega su questo telefono la Famiglia condivisa da un altro componente e la scarica. */
export async function collegaFamigliaCondivisa(foglioId: string, link?: string) {
  await storeFamiglia.salvaDrive({ foglioId, link, collegato: true, condiviso: true });
  await sincronizzaContabilita(storeFamiglia);
}

async function sincronizzaContabilita(st: Store) {
  const inizio = new Date().toISOString();
  {
    // 1. Il foglio della contabilità: quello noto, oppure lo cerco su Drive, oppure lo creo.
    let { foglioId, link } = st.get().drive;
    if (!foglioId && st.get().drive.condiviso) throw new Error('Il foglio della Famiglia condiviso non è più collegato: scegli di nuovo il foglio in Altro → Famiglia');
    if (!foglioId) {
      const f = (await trovaFoglio(st.contabilita)) ?? (await creaFoglio(st.contabilita, TITOLI[st.contabilita]));
      foglioId = f.id; link = f.link;
      await st.salvaDrive({ foglioId, link });
    }

    // 2. Leggo tutte le schede (aggiungendo quelle introdotte da versioni nuove dell'app).
    const nomi = Object.keys(SCHEDE) as NomeScheda[];
    let remoto: Record<NomeScheda, Valore[][]>;
    try {
      await assicuraSchede(foglioId);
      remoto = await leggiSchede(foglioId, nomi);
    } catch (e) {
      if ((e as Error).message.includes('404') && st.get().drive.condiviso) throw new Error('Non riesco ad aprire il foglio della Famiglia: chiedi di condividerlo di nuovo con te');
      if ((e as Error).message.includes('404')) { await st.salvaDrive({ foglioId: undefined, link: undefined }); throw new Error('Il foglio su Drive non si trova più: riprova per crearne uno nuovo'); }
      throw e;
    }
    // Intestazioni del foglio; se una versione nuova dell'app ha aggiunto colonne, le accodo.
    const intestazioni = (n: NomeScheda) => {
      const presenti = remoto[n][0]?.length ? remoto[n][0].map((h) => String(h)) : [];
      return presenti.length ? [...presenti, ...SCHEDE[n].filter((c) => !presenti.includes(c))] : [...SCHEDE[n]];
    };
    const daEstendere = nomi.filter((n) => remoto[n][0]?.length && intestazioni(n).length > remoto[n][0].length);
    await scriviIntervalli(foglioId, daEstendere.map((n) => ({ range: `${n}!A1`, values: [intestazioni(n)] })));

    const locale = st.get();
    const inviando = [...locale.daInviare];
    const impRemote = righeAImpostazioni(righeAOggetti(remoto.Impostazioni));
    const metaRemota: Meta = (impRemote as Record<string, unknown>)._meta as Meta ?? {};

    // 3. Movimenti: unione riga per riga.
    const remoti = righeAOggetti(remoto.Movimenti)
      .map((o, i) => ({ o, riga: i + 2 }))
      .filter((x) => movimentoValido(x.o))
      .map((x) => ({ m: x.o as unknown as Movimento, riga: x.riga }));
    const unione = unisciMovimenti(locale.movimenti, remoti);

    // 4. Raccolte piccole: vince la più recente.
    const contiRemoti = righeAOggetti(remoto.Conti).filter(contoValido).map((o, i) => normalizzaConto(o as unknown as Conto, i));
    const categorieRemote = righeAOggetti(remoto.Categorie).filter(categoriaValida).map((o) => ({ attiva: true, ...(o as unknown as Categoria) }));
    const budgetRemoto = righeAOggetti(remoto.Budget).map(rigaABudget).filter((b): b is Budget => !!b);
    const previsioniRemote = righeAOggetti(remoto.Previsioni).filter(previsioneValida) as unknown as Previsione[];
    const ricorrentiRemote = righeAOggetti(remoto.Ricorrenti).filter(ricorrenteValida).map((o) => ({ attiva: true, automatica: false, ...(o as unknown as Ricorrente) }));
    const noteRemote = righeAOggetti(remoto.Note).filter(notaValida).map((o) => ({ collegamento: 'nessuno', titolo: '', testo: '', ...(o as unknown as Nota) }) as Nota);
    const noteUnite = unisciNote(locale.note, noteRemote);
    const patrRemoto = righeAOggetti(remoto.Patrimonio).filter(posizioneValida).map((o) => {
      const v = o.valore === undefined || o.valore === '' ? undefined : Number(o.valore);
      return { ...(o as unknown as Posizione), valore: v !== undefined && Number.isFinite(v) ? v : undefined };
    });
    const patrUnito = unisciNote(locale.patrimonio, patrRemoto);
    const { _meta: _x, ...impSenzaMeta } = impRemote as Record<string, unknown>;

    const vinc = {
      conti: confrontaRaccolta(locale.meta.conti, metaRemota.conti, locale.conti.length === 0, contiRemoti.length === 0),
      categorie: confrontaRaccolta(locale.meta.categorie, metaRemota.categorie, locale.categorie.length === 0, categorieRemote.length === 0),
      budget: confrontaRaccolta(locale.meta.budget, metaRemota.budget, locale.budget.length === 0, budgetRemoto.length === 0),
      previsioni: confrontaRaccolta(locale.meta.previsioni, metaRemota.previsioni, locale.previsioni.length === 0, previsioniRemote.length === 0),
      ricorrenti: confrontaRaccolta(locale.meta.ricorrenti, metaRemota.ricorrenti, locale.ricorrenti.length === 0, ricorrentiRemote.length === 0),
      impostazioni: confrontaRaccolta(locale.meta.impostazioni, metaRemota.impostazioni, false, Object.keys(impSenzaMeta).length === 0),
    };
    const finale = {
      conti: vinc.conti === 'remoto' ? contiRemoti : locale.conti,
      categorie: vinc.categorie === 'remoto' ? categorieRemote : locale.categorie,
      budget: vinc.budget === 'remoto' ? budgetRemoto : locale.budget,
      previsioni: vinc.previsioni === 'remoto' ? previsioniRemote : locale.previsioni,
      ricorrenti: vinc.ricorrenti === 'remoto' ? ricorrentiRemote : locale.ricorrenti,
      impostazioni: vinc.impostazioni === 'remoto' ? { ...IMPOSTAZIONI_DEFAULT, ...(impSenzaMeta as Partial<Impostazioni>) } : locale.impostazioni,
    };
    const metaFinale: Meta = {};
    (Object.keys(vinc) as (keyof Meta)[]).forEach((k) => { metaFinale[k] = vinc[k] === 'remoto' ? metaRemota[k] : locale.meta[k] ?? metaRemota[k]; });

    // 5. Scrivo sul foglio ciò che il telefono ha di più recente.
    const nomiLettura: Nomi = {
      conto: new Map(finale.conti.map((c) => [c.id, c.nome])),
      categoria: new Map(finale.categorie.map((c) => [c.id, { nome: c.nome, macro: c.macro }])),
    };
    const hMov = intestazioni('Movimenti');
    if (remoto.Movimenti.length === 0) await scriviIntervalli(foglioId, [{ range: 'Movimenti!A1', values: [hMov] }]);
    await scriviIntervalli(foglioId, unione.daAggiornare.map(({ riga, m }) => ({ range: `Movimenti!A${riga}`, values: [movimentoARiga(m, hMov, nomiLettura)] })));
    if (unione.daAggiungere.length) await aggiungiRighe(foglioId, 'Movimenti', unione.daAggiungere.map((m) => movimentoARiga(m, hMov, nomiLettura)));

    if (vinc.conti === 'locale') await riscriviScheda(foglioId, 'Conti', intestazioni('Conti'), finale.conti.map((c) => oggettoARiga(c as unknown as Record<string, unknown>, intestazioni('Conti'))));
    if (vinc.categorie === 'locale') await riscriviScheda(foglioId, 'Categorie', intestazioni('Categorie'), finale.categorie.map((c) => oggettoARiga(c as unknown as Record<string, unknown>, intestazioni('Categorie'))));
    if (vinc.budget === 'locale') await riscriviScheda(foglioId, 'Budget', intestazioni('Budget'), finale.budget.map((b) => budgetARiga(b, intestazioni('Budget'))));
    if (vinc.ricorrenti === 'locale') await riscriviScheda(foglioId, 'Ricorrenti', intestazioni('Ricorrenti'), finale.ricorrenti.map((x) => oggettoARiga(x as unknown as Record<string, unknown>, intestazioni('Ricorrenti'))));
    if (!stesseNote(patrUnito, patrRemoto)) await riscriviScheda(foglioId, 'Patrimonio', intestazioni('Patrimonio'), patrUnito.map((x) => oggettoARiga(x as unknown as Record<string, unknown>, intestazioni('Patrimonio'))));
    if (!stesseNote(noteUnite, noteRemote)) await riscriviScheda(foglioId, 'Note', intestazioni('Note'), noteUnite.map((x) => oggettoARiga(x as unknown as Record<string, unknown>, intestazioni('Note'))));
    if (vinc.previsioni === 'locale') await riscriviScheda(foglioId, 'Previsioni', intestazioni('Previsioni'), finale.previsioni.map((x) => oggettoARiga(x as unknown as Record<string, unknown>, intestazioni('Previsioni'))));
    const metaCambiata = (Object.keys(metaFinale) as (keyof Meta)[]).some((k) => metaFinale[k] !== metaRemota[k]);
    if (vinc.impostazioni === 'locale' || metaCambiata) {
      await riscriviScheda(foglioId, 'Impostazioni', ['chiave', 'valore'], [...impostazioniARighe(finale.impostazioni), ['_meta', JSON.stringify(metaFinale)]]);
    }

    // 5b. Proposte dalle email (le scrive lo script di Gmail nel foglio personale): invio le decisioni prese sul telefono.
    if (st.contabilita === 'personale') {
      const hP = intestazioni('Proposte');
      if (remoto.Proposte.length === 0) await scriviIntervalli(foglioId, [{ range: 'Proposte!A1', values: [hP] }]);
      const righeP = righeAOggetti(remoto.Proposte).map((o, i) => ({ stato: 'nuova', ...(o as unknown as Proposta), riga: i + 2 }) as Proposta).filter((p) => p.id);
      const esiti = st.get().esitiProposte;
      const daScrivere = righeP.filter((p) => esiti[p.id] && (p.stato !== esiti[p.id].stato || (p.movimentoId ?? '') !== (esiti[p.id].movimentoId ?? '')));
      await scriviIntervalli(foglioId, daScrivere.map((p) => ({ range: `Proposte!A${p.riga}`, values: [oggettoARiga({ ...p, ...esiti[p.id] } as unknown as Record<string, unknown>, hP)] })));
      await st.applicaProposte(righeP, Object.keys(esiti));
    }

    // 6. Aggiorno il telefono con ciò che è arrivato dal foglio, senza perdere quanto inserito nel frattempo.
    const ora = st.get();
    const nelFrattempo = ora.movimenti.filter((m) => m.modificatoIl >= inizio);
    if (nelFrattempo.length) {
      const perId = new Map(unione.risultato.map((m) => [m.id, m]));
      nelFrattempo.forEach((m) => perId.set(m.id, m));
      unione.risultato = [...perId.values()];
    }
    (['conti', 'categorie', 'budget', 'previsioni', 'ricorrenti', 'impostazioni'] as const).forEach((k) => { if (ora.meta[k] !== locale.meta[k]) { vinc[k] = 'pari'; metaFinale[k] = ora.meta[k]; } });
    const versioniLocali = new Map(ora.movimenti.map((l) => [l.id, l.modificatoIl]));
    const arrivati = unione.risultato.length !== ora.movimenti.length || unione.risultato.some((m) => versioniLocali.get(m.id) !== m.modificatoIl);
    await st.applicaRemoto({
      ...(arrivati ? { movimenti: unione.risultato } : {}),
      ...(vinc.conti === 'remoto' ? { conti: finale.conti } : {}),
      ...(vinc.categorie === 'remoto' ? { categorie: finale.categorie } : {}),
      ...(vinc.budget === 'remoto' ? { budget: finale.budget } : {}),
      ...(vinc.previsioni === 'remoto' ? { previsioni: finale.previsioni } : {}),
      ...(vinc.ricorrenti === 'remoto' ? { ricorrenti: finale.ricorrenti } : {}),
      ...(() => { const n = unisciNote(ora.note, noteUnite); return stesseNote(n, ora.note) ? {} : { note: n }; })(),
      ...(() => { const n = unisciNote(ora.patrimonio, patrUnito); return stesseNote(n, ora.patrimonio) ? {} : { patrimonio: n }; })(),
      ...(vinc.impostazioni === 'remoto' ? { impostazioni: finale.impostazioni } : {}),
    }, metaFinale);
    await st.inviati(inviando);
    await st.salvaDrive({ ultimaSync: inizio });
    exportMensile(st).catch((e) => console.warn('Export mensile non riuscito', e));
  }
}

function normalizzaConto(c: Conto, i: number): Conto {
  return {
    ...c,
    saldoIniziale: c.saldoIniziale ?? 0,
    dataSaldoIniziale: c.dataSaldoIniziale ?? '2000-01-01',
    liquidita: c.liquidita ?? c.tipo !== 'carta',
    nelPatrimonio: c.nelPatrimonio ?? true,
    attivo: c.attivo ?? true,
    ordine: c.ordine ?? i,
    colore: c.colore ?? COLORI_CONTO[i % COLORI_CONTO.length],
  };
}

// Dati di esempio sul telefono: non devono mai finire sul Drive.
export const ciSonoDatiEsempio = () => storePersonale.get().movimenti.some((m) => m.id.startsWith('es-')) || storePersonale.get().conti.some((c) => c.id === 'c-principale');

// Una volta al mese, alla prima sincronizzazione del mese: copia in Excel (layout e tutti i dati) del mese
// appena chiuso nella cartella Bilancio/Export del Drive.
async function exportMensile(st: Store) {
  if (st.get().drive.condiviso) return; // la copia mensile della Famiglia la fa il telefono di chi ha creato il foglio
  const ora = new Date();
  const chiave = `${ora.getFullYear()}-${String(ora.getMonth() + 1).padStart(2, '0')}`;
  const memo = st.contabilita === 'personale' ? 'bilancio.exportMensile' : 'bilancio.exportMensile.famiglia';
  if (localStorage.getItem(memo) === chiave) return;
  const chiuso = new Date(ora.getFullYear(), ora.getMonth() - 1, 1);
  const anno = chiuso.getFullYear();
  const etichetta = `${anno}-${String(chiuso.getMonth() + 1).padStart(2, '0')}`;
  const { layoutAnno, tuttiIDati } = await import('../export/layout');
  const { MIME_XLSX } = await import('../export/salva');
  const s = st.get();
  if (!s.movimenti.some((m) => m.data.startsWith(etichetta))) { localStorage.setItem(memo, chiave); return; }
  const nomeLayout = `Bilancio_${st.contabilita}_${anno} (fine ${etichetta}).xlsx`;
  const nomeDati = `Bilancio_dati${st.contabilita === 'famiglia' ? '_famiglia' : ''} (fine ${etichetta}).xlsx`;
  if (!(await esisteExport(nomeLayout))) await caricaSuDrive(nomeLayout, await layoutAnno(s, anno), MIME_XLSX);
  if (!(await esisteExport(nomeDati))) await caricaSuDrive(nomeDati, await tuttiIDati(s), MIME_XLSX);
  localStorage.setItem(memo, chiave);
}

// Note: unione per id, vince la versione modificata più di recente.
function unisciNote<T extends { id: string; creatoIl: string; modificatoIl: string }>(a: T[], b: T[]): T[] {
  const perId = new Map<string, T>();
  [...a, ...b].forEach((n) => { const x = perId.get(n.id); if (!x || n.modificatoIl > x.modificatoIl) perId.set(n.id, n); });
  return [...perId.values()].sort((x, y) => x.creatoIl.localeCompare(y.creatoIl));
}
function stesseNote(a: { id: string; modificatoIl: string }[], b: { id: string; modificatoIl: string }[]): boolean {
  if (a.length !== b.length) return false;
  const v = new Map(b.map((n) => [n.id, n.modificatoIl]));
  return a.every((n) => v.get(n.id) === n.modificatoIl);
}

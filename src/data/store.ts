// Archivio locale sul telefono (IndexedDB), uno per contabilità (Personale e Famiglia), sincronizzato con il
// Google Sheet di ciascuna. `store` e `useStato` lavorano sulla contabilità attiva, scelta in alto nell'app.
import { useSyncExternalStore } from 'react';
import type { Budget, Categoria, Conto, Impostazioni, Movimento, Nota, Posizione, Previsione, Proposta, Ricorrente } from './types';
import { IMPOSTAZIONI_DEFAULT } from './types';

/**
 * Ordine delle categorie: le macro-categorie restano nel loro ordine, dentro ciascuna le voci vanno in ordine
 * alfabetico con «Altre…» / «Altro…» sempre in fondo. Rinumera «ordine», così vale ovunque l'app ordini per ordine.
 */
export function ordinaCategorie(categorie: Categoria[]): Categoria[] {
  const altra = (c: Categoria) => /^altr[eoi]\b/i.test(c.nome.trim());
  const primo = new Map<string, number>();
  for (const c of categorie) { const k = `${c.tipo}|${c.macro}`; primo.set(k, Math.min(primo.get(k) ?? Infinity, c.ordine)); }
  const ord = [...categorie].sort((a, b) => {
    const ka = `${a.tipo}|${a.macro}`, kb = `${b.tipo}|${b.macro}`;
    if (ka !== kb) return (primo.get(ka)! - primo.get(kb)!) || ka.localeCompare(kb);
    if (altra(a) !== altra(b)) return altra(a) ? 1 : -1;
    return a.nome.localeCompare(b.nome, 'it', { sensitivity: 'base' });
  });
  return ord.map((c, i) => (c.ordine === i ? c : { ...c, ordine: i }));
}
import { CATEGORIE_NUOVE, categorieDefault, categorieFamigliaDefault } from './defaults';

export interface Pacchetto {
  formato: 'bilancio-avvio';
  descrizione?: string;
  conti?: Conto[];
  categorie?: Categoria[]; // sostituiscono l'albero attuale
  categorieAggiuntive?: Categoria[]; // aggiunte solo se mancano (es. categorie storiche)
  budget?: Budget[];
  previsioni?: Previsione[];
  movimenti?: Movimento[];
  patrimonio?: Posizione[]; // posizioni del patrimonio (sostituiscono quelle con lo stesso id)
  impostazioni?: Partial<Impostazioni>;
}

export interface Meta { conti?: string; categorie?: string; budget?: string; impostazioni?: string; previsioni?: string; ricorrenti?: string }
export interface StatoDrive { foglioId?: string; link?: string; ultimaSync?: string; collegato?: boolean; condiviso?: boolean } // condiviso: foglio di un altro componente, scelto con la finestra di Google

export interface Stato {
  pronto: boolean;
  meta: Meta; // ultima modifica di ogni raccolta (per la sincronizzazione)
  daInviare: string[]; // id dei movimenti modificati sul telefono e non ancora inviati al foglio
  drive: StatoDrive;
  movimenti: Movimento[];
  conti: Conto[];
  categorie: Categoria[];
  budget: Budget[];
  previsioni: Previsione[];
  ricorrenti: Ricorrente[];
  note: Nota[];
  proposte: Proposta[]; // spese proposte dalle email (solo contabilità personale)
  esitiProposte: Record<string, Pick<Proposta, 'stato' | 'movimentoId'>>; // decisioni non ancora scritte sul foglio
  patrimonio: Posizione[];
  impostazioni: Impostazioni;
}

export type NomeContabilita = 'personale' | 'famiglia';
export const DB_CONTABILITA: Record<NomeContabilita, string> = { personale: 'bilancio', famiglia: 'bilancio-famiglia' };
const DB_VERSION = 1;

function apriDb(nome: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(nome, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('movimenti')) db.createObjectStore('movimenti', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function richiesta<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export const nuovoId = () =>
  (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

export class Store {
  private stato: Stato = { pronto: false, meta: {}, drive: {}, daInviare: [], movimenti: [], conti: [], categorie: [], budget: [], previsioni: [], ricorrenti: [], note: [], proposte: [], esitiProposte: {}, patrimonio: [], impostazioni: IMPOSTAZIONI_DEFAULT };
  private ascoltatori = new Set<() => void>();
  // Chiamata dopo ogni modifica fatta dall'utente (la sincronizzazione la usa per partire).
  onModifica: () => void = () => {};
  // Chiamata dopo un salvataggio fatto dall'utente (es. per allineare la contabilità di Famiglia).
  onSalvati: (movimenti: Movimento[]) => void = () => {};
  // Famiglia: chi registra (il componente di questo telefono); resta quello originale nelle modifiche.
  autore: () => string | undefined = () => undefined;
  // Prima di salvare: traduce i conti dell'altra contabilità scelti nei moduli (f:… conto della Famiglia, membro:… componente).
  normalizza: <T extends Partial<Movimento>>(m: T) => T = (m) => m;
  private conAutore<T extends { id?: string; autore?: string }>(m: T): T {
    m = this.normalizza(m as Partial<Movimento>) as unknown as T;
    if (this.contabilita !== 'famiglia') return m;
    const prima = m.id ? this.stato.movimenti.find((x) => x.id === m.id)?.autore : undefined;
    const autore = m.autore ?? prima ?? this.autore();
    return autore ? { ...m, autore } : m;
  }
  private db: Promise<IDBDatabase> | null = null;

  constructor(readonly contabilita: NomeContabilita, private categorieIniziali: () => Categoria[]) {
    if (typeof indexedDB !== 'undefined') {
      this.db = apriDb(DB_CONTABILITA[contabilita]);
      this.carica().catch((e) => console.error('Caricamento dati non riuscito', e));
    }
  }

  get = () => this.stato;

  subscribe = (fn: () => void) => {
    this.ascoltatori.add(fn);
    return () => this.ascoltatori.delete(fn);
  };

  private imposta(parziale: Partial<Stato>) {
    if (parziale.categorie) parziale = { ...parziale, categorie: ordinaCategorie(parziale.categorie) };
    this.stato = { ...this.stato, ...parziale };
    this.ascoltatori.forEach((fn) => fn());
  }

  private async kvGet<T>(chiave: string): Promise<T | undefined> {
    const db = await this.db!;
    return richiesta(db.transaction('kv').objectStore('kv').get(chiave)) as Promise<T | undefined>;
  }

  private async kvSet(chiave: string, valore: unknown) {
    const db = await this.db!;
    await richiesta(db.transaction('kv', 'readwrite').objectStore('kv').put(valore, chiave));
  }

  private async carica() {
    const db = await this.db!;
    const movimenti = (await richiesta(db.transaction('movimenti').objectStore('movimenti').getAll())) as Movimento[];
    let categorie = await this.kvGet<Categoria[]>('categorie');
    if (!categorie || categorie.length === 0) {
      categorie = this.categorieIniziali();
      await this.kvSet('categorie', categorie);
    }
    if (this.contabilita === 'personale') categorie = await this.migraCategorie(categorie);
    else {
      // Famiglia: le spese di acquisto della casa vanno nel patrimonio (una volta sola).
      const migr = (await this.kvGet<string[]>('migrazioni')) ?? [];
      if (!migr.includes('acquisto-casa-capitalizzato')) {
        categorie = categorie.map((c) => (c.macro === 'Acquisto casa' && c.tipo === 'spesa' ? { ...c, capitalizzata: true } : c));
        await this.kvSet('categorie', categorie);
        await this.kvSet('meta', { ...((await this.kvGet<Meta>('meta')) ?? {}), categorie: new Date().toISOString() });
        await this.kvSet('migrazioni', [...migr, 'acquisto-casa-capitalizzato']);
      }
    }
    this.imposta({
      pronto: true,
      movimenti,
      categorie,
      conti: (await this.kvGet<Conto[]>('conti')) ?? [],
      budget: (await this.kvGet<Budget[]>('budget')) ?? [],
      previsioni: (await this.kvGet<Previsione[]>('previsioni')) ?? [],
      ricorrenti: (await this.kvGet<Ricorrente[]>('ricorrenti')) ?? [],
      note: (await this.kvGet<Nota[]>('note')) ?? [],
      proposte: (await this.kvGet<Proposta[]>('proposte')) ?? [],
      esitiProposte: (await this.kvGet<Record<string, Pick<Proposta, 'stato' | 'movimentoId'>>>('esitiProposte')) ?? {},
      patrimonio: (await this.kvGet<Posizione[]>('patrimonio')) ?? [],
      impostazioni: { ...IMPOSTAZIONI_DEFAULT, ...((await this.kvGet<Impostazioni>('impostazioni')) ?? {}) },
      meta: (await this.kvGet<Meta>('meta')) ?? {},
      drive: (await this.kvGet<StatoDrive>('drive')) ?? {},
      daInviare: (await this.kvGet<string[]>('daInviare')) ?? [],
    });
  }

  // Categorie introdotte da versioni nuove dell'app (es. Tredicesima), aggiunte una volta sola.
  private async migraCategorie(categorie: Categoria[]): Promise<Categoria[]> {
    const migrazioni = (await this.kvGet<string[]>('migrazioni')) ?? [];
    const daAggiungere = CATEGORIE_NUOVE.filter((c) => !migrazioni.includes(c.id) && !categorie!.some((x) => x.id === c.id || (x.tipo === c.tipo && x.nome.toLowerCase() === c.nome.toLowerCase())));
    if (daAggiungere.length) {
      // Subito dopo la prima voce di entrata ("Paga lavoro").
      const primaEntrata = categorie.filter((c) => c.tipo === 'entrata').sort((a, b) => a.ordine - b.ordine)[0];
      categorie = [...categorie, ...daAggiungere.map((c) => ({ ...c, ordine: (primaEntrata?.ordine ?? 0) + 0.5 }))];
      await this.kvSet('categorie', categorie);
      const meta = { ...((await this.kvGet<Meta>('meta')) ?? {}), categorie: new Date().toISOString() };
      await this.kvSet('meta', meta);
    }
    await this.kvSet('migrazioni', [...new Set([...migrazioni, ...CATEGORIE_NUOVE.map((c) => c.id)])]);
    return categorie;
  }

  async salvaMovimento(m: Omit<Movimento, 'id' | 'creatoIl' | 'modificatoIl'> & { id?: string; creatoIl?: string }) {
    const ora = new Date().toISOString();
    const completo: Movimento = { ...this.conAutore(m), id: m.id ?? nuovoId(), creatoIl: m.creatoIl ?? ora, modificatoIl: ora };
    const db = await this.db!;
    await richiesta(db.transaction('movimenti', 'readwrite').objectStore('movimenti').put(completo));
    const altri = this.stato.movimenti.filter((x) => x.id !== completo.id);
    const daInviare = this.stato.daInviare.includes(completo.id) ? this.stato.daInviare : [...this.stato.daInviare, completo.id];
    await this.kvSet('daInviare', daInviare);
    this.imposta({ movimenti: [...altri, completo], daInviare });
    this.onModifica();
    this.onSalvati([completo]);
    return completo;
  }

  // Più movimenti in una volta (import dalla banca).
  async salvaMovimenti(lista: (Omit<Movimento, 'creatoIl' | 'modificatoIl'> & { creatoIl?: string })[]) {
    if (!lista.length) return;
    const ora = new Date().toISOString();
    const completi: Movimento[] = lista.map((m) => ({ ...this.conAutore(m), creatoIl: m.creatoIl ?? ora, modificatoIl: ora }));
    const db = await this.db!;
    const tx = db.transaction('movimenti', 'readwrite');
    completi.forEach((m) => tx.objectStore('movimenti').put(m));
    await new Promise<void>((ok, ko) => { tx.oncomplete = () => ok(); tx.onerror = () => ko(tx.error); });
    const ids = new Set(completi.map((m) => m.id));
    const daInviare = [...new Set([...this.stato.daInviare, ...ids])];
    await this.kvSet('daInviare', daInviare);
    this.imposta({ movimenti: [...this.stato.movimenti.filter((x) => !ids.has(x.id)), ...completi], daInviare });
    this.onModifica();
    this.onSalvati(completi);
  }

  // Cancellazione logica: la riga resta, marcata come eliminata (specifiche, sezione 2).
  async eliminaMovimento(id: string) {
    const m = this.stato.movimenti.find((x) => x.id === id);
    if (m) await this.salvaMovimento({ ...m, eliminato: true });
  }

  async salvaConto(c: Conto) {
    const conti = [...this.stato.conti.filter((x) => x.id !== c.id), c].sort((a, b) => a.ordine - b.ordine);
    await this.kvSet('conti', conti);
    this.imposta({ conti });
    await this.tocca('conti');
  }

  async salvaCategorie(categorie: Categoria[]) {
    await this.kvSet('categorie', categorie);
    this.imposta({ categorie });
    await this.tocca('categorie');
  }

  async salvaBudget(voci: Budget[]) {
    const ids = new Set(voci.map((b) => b.id));
    const budget = [...this.stato.budget.filter((b) => !ids.has(b.id)), ...voci];
    await this.kvSet('budget', budget);
    this.imposta({ budget });
    await this.tocca('budget');
  }

  async salvaPrevisioni(voci: Previsione[]) {
    const ids = new Set(voci.map((b) => b.id));
    const previsioni = [...this.stato.previsioni.filter((b) => !ids.has(b.id)), ...voci.filter((v) => v.importo !== 0)];
    await this.kvSet('previsioni', previsioni);
    this.imposta({ previsioni });
    await this.tocca('previsioni');
  }

  // Note: unione per id (vince la modifica più recente), come i movimenti.
  async salvaNota(n: Omit<Nota, 'id' | 'creatoIl' | 'modificatoIl'> & { id?: string; creatoIl?: string }) {
    const ora = new Date().toISOString();
    const nota: Nota = { ...n, id: n.id ?? `nota-${nuovoId()}`, creatoIl: n.creatoIl ?? ora, modificatoIl: ora };
    const note = [...this.stato.note.filter((x) => x.id !== nota.id), nota];
    await this.kvSet('note', note);
    this.imposta({ note });
    this.onModifica();
    return nota;
  }
  // Patrimonio: come le note, unione per id (vince la modifica più recente).
  async salvaPosizioni(lista: (Omit<Posizione, 'creatoIl' | 'modificatoIl'> & { creatoIl?: string })[]) {
    const ora = new Date().toISOString();
    const nuove = lista.map((p) => ({ ...p, creatoIl: p.creatoIl ?? ora, modificatoIl: ora }) as Posizione);
    const ids = new Set(nuove.map((p) => p.id));
    const patrimonio = [...this.stato.patrimonio.filter((x) => !ids.has(x.id)), ...nuove];
    await this.kvSet('patrimonio', patrimonio);
    this.imposta({ patrimonio });
    this.onModifica();
  }

  async eliminaNota(id: string) {
    const n = this.stato.note.find((x) => x.id === id);
    if (n) await this.salvaNota({ ...n, eliminato: true });
  }

  async salvaRicorrente(r: Ricorrente) {
    const ricorrenti = [...this.stato.ricorrenti.filter((x) => x.id !== r.id), r];
    await this.kvSet('ricorrenti', ricorrenti);
    this.imposta({ ricorrenti });
    await this.tocca('ricorrenti');
  }

  async salvaImpostazioni(parziale: Partial<Impostazioni>) {
    const impostazioni = { ...this.stato.impostazioni, ...parziale };
    await this.kvSet('impostazioni', impostazioni);
    this.imposta({ impostazioni });
    await this.tocca('impostazioni');
  }

  private async tocca(raccolta: keyof Meta) {
    const meta = { ...this.stato.meta, [raccolta]: new Date().toISOString() };
    await this.kvSet('meta', meta);
    this.imposta({ meta });
    this.onModifica();
  }

  // Dopo l'invio al foglio: tolgo dalla coda solo gli id inviati (quelli aggiunti nel frattempo restano).
  async inviati(ids: string[]) {
    const fatti = new Set(ids);
    const daInviare = this.stato.daInviare.filter((id) => !fatti.has(id));
    await this.kvSet('daInviare', daInviare);
    this.imposta({ daInviare });
  }

  async salvaDrive(parziale: Partial<StatoDrive>) {
    const drive = { ...this.stato.drive, ...parziale };
    await this.kvSet('drive', drive);
    this.imposta({ drive });
  }

  // Proposte dalle email: la decisione (registrata o scartata) vale subito sul telefono e va sul foglio alla sincronizzazione.
  async esitoProposta(id: string, esito: Pick<Proposta, 'stato' | 'movimentoId'>) {
    const esitiProposte = { ...this.stato.esitiProposte, [id]: esito };
    const proposte = this.stato.proposte.map((p) => (p.id === id ? { ...p, ...esito } : p));
    await this.kvSet('esitiProposte', esitiProposte);
    await this.kvSet('proposte', proposte);
    this.imposta({ esitiProposte, proposte });
    this.onModifica();
  }

  /** Proposte lette dal foglio; gli esiti già scritti escono dall'elenco delle decisioni da inviare. */
  async applicaProposte(proposte: Proposta[], scritti: string[]) {
    const esitiProposte = { ...this.stato.esitiProposte };
    scritti.forEach((id) => delete esitiProposte[id]);
    const conEsiti = proposte.map((p) => (esitiProposte[p.id] ? { ...p, ...esitiProposte[p.id] } : p));
    await this.kvSet('esitiProposte', esitiProposte);
    await this.kvSet('proposte', conEsiti);
    this.imposta({ esitiProposte, proposte: conEsiti });
  }

  // Applica i dati arrivati dal foglio Google, senza segnarli come modifiche locali.
  async applicaRemoto(dati: Partial<Pick<Stato, 'movimenti' | 'conti' | 'categorie' | 'budget' | 'previsioni' | 'ricorrenti' | 'note' | 'patrimonio' | 'impostazioni'>>, meta: Meta) {
    const db = await this.db!;
    const tx = db.transaction(['movimenti', 'kv'], 'readwrite');
    if (dati.movimenti) {
      const ms = tx.objectStore('movimenti');
      ms.clear();
      dati.movimenti.forEach((m) => ms.put(m));
    }
    const kv = tx.objectStore('kv');
    if (dati.conti) kv.put(dati.conti, 'conti');
    if (dati.categorie) kv.put(dati.categorie, 'categorie');
    if (dati.budget) kv.put(dati.budget, 'budget');
    if (dati.previsioni) kv.put(dati.previsioni, 'previsioni');
    if (dati.ricorrenti) kv.put(dati.ricorrenti, 'ricorrenti');
    if (dati.note) kv.put(dati.note, 'note');
    if (dati.patrimonio) kv.put(dati.patrimonio, 'patrimonio');
    if (dati.impostazioni) kv.put(dati.impostazioni, 'impostazioni');
    const nuovaMeta = { ...this.stato.meta, ...meta };
    kv.put(nuovaMeta, 'meta');
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    this.imposta({ ...dati, meta: nuovaMeta });
  }

  // Sostituisce tutti i dati (usato da "dati di esempio" e, in futuro, dalla sincronizzazione).
  async sostituisciTutto(dati: Omit<Stato, 'pronto' | 'meta' | 'drive' | 'daInviare' | 'previsioni' | 'ricorrenti' | 'note' | 'patrimonio' | 'proposte' | 'esitiProposte'> & { previsioni?: Previsione[]; ricorrenti?: Ricorrente[]; note?: Nota[]; patrimonio?: Posizione[] }) {
    const db = await this.db!;
    const tx = db.transaction(['movimenti', 'kv'], 'readwrite');
    const ms = tx.objectStore('movimenti');
    ms.clear();
    dati.movimenti.forEach((m) => ms.put(m));
    const kv = tx.objectStore('kv');
    kv.put(dati.conti, 'conti');
    kv.put(dati.categorie, 'categorie');
    kv.put(dati.budget, 'budget');
    kv.put(dati.previsioni ?? [], 'previsioni');
    kv.put(dati.ricorrenti ?? [], 'ricorrenti');
    kv.put(dati.note ?? [], 'note');
    kv.put(dati.patrimonio ?? [], 'patrimonio');
    kv.put(dati.impostazioni, 'impostazioni');
    kv.put({}, 'meta');
    kv.put([], 'daInviare');
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    this.imposta({ ...dati, previsioni: dati.previsioni ?? [], ricorrenti: dati.ricorrenti ?? [], note: dati.note ?? [], patrimonio: dati.patrimonio ?? [], meta: {}, daInviare: [], pronto: true });
  }

  // File di avvio (conti, categorie, budget, movimenti, impostazioni) preparato a partire dall'Excel.
  async importaPacchetto(p: Pacchetto) {
    const ora = new Date().toISOString();
    if (p.conti?.length) {
      const ids = new Set(p.conti.map((c) => c.id));
      const conti = [...this.stato.conti.filter((c) => !ids.has(c.id)), ...p.conti].sort((a, b) => a.ordine - b.ordine);
      await this.kvSet('conti', conti);
      this.imposta({ conti });
      await this.tocca('conti');
    }
    if (p.categorie?.length) {
      // Le categorie già usate da movimenti esistenti restano (disattivate) per non perdere lo storico.
      const nuove = new Set(p.categorie.map((c) => c.id));
      const usate = new Set(this.stato.movimenti.map((m) => m.categoriaId).filter(Boolean));
      const tenute = this.stato.categorie.filter((c) => !nuove.has(c.id) && usate.has(c.id)).map((c) => ({ ...c, attiva: false, ordine: 10000 + c.ordine }));
      // Le categorie introdotte dall'app (es. Tredicesima) restano anche se il file non le contiene.
      const nuoveApp = (this.contabilita === 'personale' ? CATEGORIE_NUOVE : []).filter((c) => !p.categorie!.some((x) => x.id === c.id || (x.tipo === c.tipo && x.nome.toLowerCase() === c.nome.toLowerCase())))
        .map((c) => ({ ...c, ordine: (p.categorie!.find((x) => x.tipo === c.tipo)?.ordine ?? 0) + 0.5 }));
      await this.salvaCategorie([...p.categorie, ...nuoveApp, ...tenute.filter((t) => !nuoveApp.some((n) => n.id === t.id))]);
    }
    if (p.categorieAggiuntive?.length) {
      const mancanti = p.categorieAggiuntive.filter((c) => !this.stato.categorie.some((x) => x.id === c.id));
      if (mancanti.length) await this.salvaCategorie([...this.stato.categorie, ...mancanti]);
    }
    if (p.budget?.length) await this.salvaBudget(p.budget);
    if (p.previsioni?.length) await this.salvaPrevisioni(p.previsioni);
    if (p.impostazioni) await this.salvaImpostazioni(p.impostazioni);
    if (p.patrimonio?.length) await this.salvaPosizioni(p.patrimonio);
    if (p.movimenti?.length) {
      // Un movimento con lo stesso id di uno già presente lo sostituisce (es. file di avvio rigenerato).
      const nuovi = p.movimenti.map((m) => ({ ...m, creatoIl: m.creatoIl ?? ora, modificatoIl: ora }));
      const sostituiti = new Set(nuovi.map((m) => m.id));
      const db = await this.db!;
      const tx = db.transaction('movimenti', 'readwrite');
      nuovi.forEach((m) => tx.objectStore('movimenti').put(m));
      await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      const daInviare = [...new Set([...this.stato.daInviare, ...nuovi.map((m) => m.id)])];
      await this.kvSet('daInviare', daInviare);
      this.imposta({ movimenti: [...this.stato.movimenti.filter((m) => !sostituiti.has(m.id)), ...nuovi], daInviare });
      this.onModifica();
    }
  }

  esporta(): string {
    const { pronto: _pronto, meta: _meta, drive: _drive, daInviare: _d, ...dati } = this.stato;
    return JSON.stringify({ formato: 'bilancio', versione: 1, esportatoIl: new Date().toISOString(), ...dati }, null, 2);
  }
}

export const storePersonale = new Store('personale', categorieDefault);
export const storeFamiglia = new Store('famiglia', categorieFamigliaDefault);
export const storeDi = (n: NomeContabilita) => (n === 'famiglia' ? storeFamiglia : storePersonale);

// ---------- Contabilità attiva ----------
const CHIAVE_ATTIVA = 'bilancio.contabilita';
let attivo: Store = (() => { try { return localStorage.getItem(CHIAVE_ATTIVA) === 'famiglia' ? storeFamiglia : storePersonale; } catch { return storePersonale; } })();
const cambi = new Set<() => void>();

export function cambiaContabilita(n: NomeContabilita) {
  attivo = storeDi(n);
  try { localStorage.setItem(CHIAVE_ATTIVA, n); } catch { /* memoria non disponibile */ }
  cambi.forEach((f) => f());
}
export const contabilitaAttiva = () => attivo.contabilita;

/** La contabilità attiva: tutte le schermate leggono e scrivono qui. */
export const store: Store = new Proxy({} as Store, {
  get: (_t, k) => { const v = (attivo as unknown as Record<string | symbol, unknown>)[k]; return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(attivo) : v; },
  set: (_t, k, v) => { (attivo as unknown as Record<string | symbol, unknown>)[k] = v; return true; },
});

const iscriviAttivo = (fn: () => void) => {
  let via = attivo.subscribe(fn);
  const cambio = () => { via(); via = attivo.subscribe(fn); fn(); };
  cambi.add(cambio);
  return () => { via(); cambi.delete(cambio); };
};
const leggiAttivo = () => attivo.get();

export function useStato(): Stato {
  return useSyncExternalStore(iscriviAttivo, leggiAttivo, leggiAttivo);
}
export function useContabilita(): NomeContabilita {
  return useSyncExternalStore((f) => { cambi.add(f); return () => { cambi.delete(f); }; }, contabilitaAttiva, contabilitaAttiva);
}
/** Stato di una contabilità precisa (es. la Famiglia vista dalla Personale). */
export function useStatoDi(n: NomeContabilita): Stato {
  const st = storeDi(n);
  return useSyncExternalStore(st.subscribe, st.get, st.get);
}

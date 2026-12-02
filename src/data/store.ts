// Archivio locale sul telefono (IndexedDB). In seguito si sincronizzerà con il Google Sheet della contabilità.
import { useSyncExternalStore } from 'react';
import type { Budget, Categoria, Conto, Impostazioni, Movimento } from './types';
import { IMPOSTAZIONI_DEFAULT } from './types';
import { categorieDefault } from './defaults';

export interface Stato {
  pronto: boolean;
  movimenti: Movimento[];
  conti: Conto[];
  categorie: Categoria[];
  budget: Budget[];
  impostazioni: Impostazioni;
}

const DB_NAME = 'bilancio';
const DB_VERSION = 1;

function apriDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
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

class Store {
  private stato: Stato = { pronto: false, movimenti: [], conti: [], categorie: [], budget: [], impostazioni: IMPOSTAZIONI_DEFAULT };
  private ascoltatori = new Set<() => void>();
  private db: Promise<IDBDatabase> | null = null;

  constructor() {
    if (typeof indexedDB !== 'undefined') {
      this.db = apriDb();
      this.carica().catch((e) => console.error('Caricamento dati non riuscito', e));
    }
  }

  get = () => this.stato;

  subscribe = (fn: () => void) => {
    this.ascoltatori.add(fn);
    return () => this.ascoltatori.delete(fn);
  };

  private imposta(parziale: Partial<Stato>) {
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
      categorie = categorieDefault();
      await this.kvSet('categorie', categorie);
    }
    this.imposta({
      pronto: true,
      movimenti,
      categorie,
      conti: (await this.kvGet<Conto[]>('conti')) ?? [],
      budget: (await this.kvGet<Budget[]>('budget')) ?? [],
      impostazioni: { ...IMPOSTAZIONI_DEFAULT, ...((await this.kvGet<Impostazioni>('impostazioni')) ?? {}) },
    });
  }

  async salvaMovimento(m: Omit<Movimento, 'id' | 'creatoIl' | 'modificatoIl'> & { id?: string; creatoIl?: string }) {
    const ora = new Date().toISOString();
    const completo: Movimento = { ...m, id: m.id ?? nuovoId(), creatoIl: m.creatoIl ?? ora, modificatoIl: ora };
    const db = await this.db!;
    await richiesta(db.transaction('movimenti', 'readwrite').objectStore('movimenti').put(completo));
    const altri = this.stato.movimenti.filter((x) => x.id !== completo.id);
    this.imposta({ movimenti: [...altri, completo] });
    return completo;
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
  }

  async salvaCategorie(categorie: Categoria[]) {
    await this.kvSet('categorie', categorie);
    this.imposta({ categorie });
  }

  async salvaBudget(voci: Budget[]) {
    const ids = new Set(voci.map((b) => b.id));
    const budget = [...this.stato.budget.filter((b) => !ids.has(b.id)), ...voci];
    await this.kvSet('budget', budget);
    this.imposta({ budget });
  }

  async salvaImpostazioni(parziale: Partial<Impostazioni>) {
    const impostazioni = { ...this.stato.impostazioni, ...parziale };
    await this.kvSet('impostazioni', impostazioni);
    this.imposta({ impostazioni });
  }

  // Sostituisce tutti i dati (usato da "dati di esempio" e, in futuro, dalla sincronizzazione).
  async sostituisciTutto(dati: Omit<Stato, 'pronto'>) {
    const db = await this.db!;
    const tx = db.transaction(['movimenti', 'kv'], 'readwrite');
    const ms = tx.objectStore('movimenti');
    ms.clear();
    dati.movimenti.forEach((m) => ms.put(m));
    const kv = tx.objectStore('kv');
    kv.put(dati.conti, 'conti');
    kv.put(dati.categorie, 'categorie');
    kv.put(dati.budget, 'budget');
    kv.put(dati.impostazioni, 'impostazioni');
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    this.imposta({ ...dati, pronto: true });
  }

  esporta(): string {
    const { pronto: _pronto, ...dati } = this.stato;
    return JSON.stringify({ formato: 'bilancio', versione: 1, esportatoIl: new Date().toISOString(), ...dati }, null, 2);
  }
}

export const store = new Store();

export function useStato(): Stato {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

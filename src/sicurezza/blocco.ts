// Blocco dell'app con PIN e, se il telefono lo permette, impronta / Face ID (WebAuthn).
// Le impostazioni valgono per questo dispositivo e non vanno su Drive.
// Il PIN non è salvato: si conserva solo un'impronta (PBKDF2-SHA256 con sale casuale).
import { useSyncExternalStore } from 'react';
import { impostaNascoste, nascostiPerDefault } from '../data/privacy';

const CHIAVE = 'bilancio.blocco';
const CHIAVE_TENTATIVI = 'bilancio.blocco.tentativi';
const ITERAZIONI = 150_000;

export interface ConfigBlocco {
  attivo: boolean;
  sale: string;          // base64
  impronta: string;      // base64 dell'hash del PIN
  lunghezza: number;     // cifre del PIN
  credenziale?: string;  // id WebAuthn (base64url) se la biometria è attiva
  dopoMinuti: number;    // 0 = appena l'app va in secondo piano
}

const ascoltatori = new Set<() => void>();
const avvisa = () => ascoltatori.forEach((f) => f());
const iscrivi = (f: () => void) => { ascoltatori.add(f); return () => { ascoltatori.delete(f); }; };

export function leggiConfig(): ConfigBlocco | null {
  try {
    const c = JSON.parse(localStorage.getItem(CHIAVE) ?? 'null') as ConfigBlocco | null;
    return c?.attivo ? c : null;
  } catch { return null; }
}
function scriviConfig(c: ConfigBlocco | null) {
  if (c) localStorage.setItem(CHIAVE, JSON.stringify(c)); else localStorage.removeItem(CHIAVE);
  cacheConfig = leggiConfig();
  avvisa();
}
let cacheConfig = leggiConfig();
export const useConfigBlocco = () => useSyncExternalStore(iscrivi, () => cacheConfig, () => cacheConfig);

// ---------- Stato bloccato / sbloccato ----------
let bloccato = !!cacheConfig;
export const useBloccato = () => useSyncExternalStore(iscrivi, () => bloccato, () => bloccato);
function sblocca() {
  bloccato = false;
  azzeraTentativi();
  avvisa();
}
export function bloccaOra() {
  if (!cacheConfig) return;
  bloccato = true;
  impostaNascoste(nascostiPerDefault());
  avvisa();
}

// Blocca di nuovo dopo il tempo scelto in secondo piano.
let nascostaDa: number | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      nascostaDa = Date.now();
      if (cacheConfig && cacheConfig.dopoMinuti === 0) bloccaOra();
    } else if (nascostaDa !== null) {
      const minuti = (Date.now() - nascostaDa) / 60000;
      nascostaDa = null;
      if (cacheConfig && minuti >= cacheConfig.dopoMinuti) bloccaOra();
    }
  });
}

// ---------- PIN ----------
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))));
const daB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (b: ArrayBuffer) => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const daB64url = (s: string) => daB64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));

async function hashPin(pin: string, sale: Uint8Array): Promise<string> {
  const chiave = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bit = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sale, iterations: ITERAZIONI }, chiave, 256);
  return b64(bit);
}

export async function impostaPin(pin: string) {
  const sale = crypto.getRandomValues(new Uint8Array(16));
  const prec = cacheConfig;
  scriviConfig({
    attivo: true, sale: b64(sale), impronta: await hashPin(pin, sale), lunghezza: pin.length,
    credenziale: prec?.credenziale, dopoMinuti: prec?.dopoMinuti ?? 1,
  });
}

export function disattivaBlocco() { scriviConfig(null); bloccato = false; avvisa(); }
export function impostaDopoMinuti(m: number) { if (cacheConfig) scriviConfig({ ...cacheConfig, dopoMinuti: m }); }

// Tentativi sbagliati: dopo 5 errori, attesa crescente (30 s, 1 min, 2 min…).
interface Tentativi { errori: number; attesaFino: number }
function leggiTentativi(): Tentativi {
  try { return JSON.parse(localStorage.getItem(CHIAVE_TENTATIVI) ?? '') as Tentativi; } catch { return { errori: 0, attesaFino: 0 }; }
}
function azzeraTentativi() { localStorage.removeItem(CHIAVE_TENTATIVI); }
export const secondiDiAttesa = () => Math.max(0, Math.ceil((leggiTentativi().attesaFino - Date.now()) / 1000));

/** true se il PIN è corretto (e sblocca l'app). */
export async function verificaPin(pin: string): Promise<boolean> {
  const c = cacheConfig;
  if (!c || secondiDiAttesa() > 0) return false;
  if ((await hashPin(pin, daB64(c.sale))) === c.impronta) { sblocca(); return true; }
  const t = leggiTentativi();
  t.errori += 1;
  if (t.errori >= 5) t.attesaFino = Date.now() + 30_000 * 2 ** Math.min(t.errori - 5, 6);
  localStorage.setItem(CHIAVE_TENTATIVI, JSON.stringify(t));
  return false;
}

/** Verifica il PIN senza sbloccare (es. per cambiare impostazioni). */
export async function pinCorretto(pin: string): Promise<boolean> {
  const c = cacheConfig;
  return !!c && (await hashPin(pin, daB64(c.sale))) === c.impronta;
}

// ---------- Biometria (WebAuthn, autenticatore del telefono) ----------
export async function biometriaDisponibile(): Promise<boolean> {
  try {
    return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch { return false; }
}

export async function attivaBiometria(): Promise<boolean> {
  if (!cacheConfig) return false;
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Bilancio' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'Bilancio', displayName: 'Bilancio' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
      attestation: 'none',
    },
  }) as PublicKeyCredential | null;
  if (!cred) return false;
  scriviConfig({ ...cacheConfig, credenziale: b64url(cred.rawId) });
  return true;
}
export function disattivaBiometria() { if (cacheConfig) scriviConfig({ ...cacheConfig, credenziale: undefined }); }

/** Chiede impronta / Face ID; true se riconosciuto (e sblocca l'app). */
export async function sbloccaConBiometria(): Promise<boolean> {
  const c = cacheConfig;
  if (!c?.credenziale) return false;
  try {
    const r = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ type: 'public-key', id: daB64url(c.credenziale), transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60_000,
      },
    }) as PublicKeyCredential | null;
    if (!r) return false;
    // Flag "utente verificato" (bit 2) nei dati dell'autenticatore.
    const dati = new Uint8Array((r.response as AuthenticatorAssertionResponse).authenticatorData);
    if (!(dati[32] & 0x04)) return false;
    sblocca();
    return true;
  } catch { return false; }
}

/** PIN dimenticato: cancella i dati su questo dispositivo (restano su Google Drive). */
export async function cancellaDatiDispositivo() {
  localStorage.clear();
  for (const nome of ['bilancio', 'bilancio-famiglia']) {
    await new Promise<void>((ok) => {
      const r = indexedDB.deleteDatabase(nome);
      r.onsuccess = r.onerror = r.onblocked = () => ok();
    });
  }
  location.hash = '';
  location.reload();
}

// Accesso a Google con Google Identity Services (token nel browser, nessun server).
// Permesso minimo: drive.file = l'app vede solo i file che crea o che le vengono aperti.
import { GOOGLE_CLIENT_ID } from './config';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const CHIAVE = 'bilancio.token';

interface TokenSalvato { accessToken: string; scade: number }

declare global {
  interface Window { google?: any }
}

let gis: Promise<void> | null = null;
function caricaGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!gis) {
    gis = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { gis = null; reject(new Error('Impossibile caricare il login di Google (sei offline?)')); };
      document.head.appendChild(s);
    });
  }
  return gis;
}

export const googleConfigurato = () => GOOGLE_CLIENT_ID.endsWith('.apps.googleusercontent.com');

function leggiToken(): TokenSalvato | null {
  try {
    const t = JSON.parse(localStorage.getItem(CHIAVE) ?? 'null') as TokenSalvato | null;
    return t && t.scade > Date.now() + 60_000 ? t : null;
  } catch { return null; }
}

// Token valido se c'è, senza mostrare nulla all'utente.
export const tokenValido = () => leggiToken()?.accessToken ?? null;

// Chiede il token a Google. Va chiamata dal tocco di un pulsante (il popup di Google lo richiede).
export async function accedi(primaVolta: boolean): Promise<string> {
  if (!googleConfigurato()) throw new Error("Manca il Client ID di Google nella configurazione dell'app");
  await caricaGis();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPE,
      callback: (r: any) => {
        if (r.error) return reject(new Error(r.error_description || r.error));
        const t: TokenSalvato = { accessToken: r.access_token, scade: Date.now() + Number(r.expires_in ?? 3600) * 1000 };
        try { localStorage.setItem(CHIAVE, JSON.stringify(t)); } catch { /* memoria piena o privata */ }
        resolve(t.accessToken);
      },
      error_callback: (e: any) => reject(new Error(e?.type === 'popup_closed' ? 'Accesso annullato' : e?.message || "Accesso a Google non riuscito")),
    });
    client.requestAccessToken({ prompt: primaVolta ? 'consent' : '' });
  });
}

export function esci() {
  const t = leggiToken();
  localStorage.removeItem(CHIAVE);
  if (t && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(t.accessToken, () => {});
}

export class TokenScaduto extends Error { constructor() { super('Sessione Google scaduta: tocca "Riconnetti"'); } }

// Chiamata alle API Google con il token corrente.
export async function api<T = any>(url: string, init: RequestInit = {}): Promise<T> {
  const token = tokenValido();
  if (!token) throw new TokenScaduto();
  const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
  if (r.status === 401) { localStorage.removeItem(CHIAVE); throw new TokenScaduto(); }
  if (!r.ok) {
    let dettaglio = '';
    try { dettaglio = (await r.json())?.error?.message ?? ''; } catch { /* nessun dettaglio */ }
    throw new Error(`Google ha risposto ${r.status}${dettaglio ? `: ${dettaglio}` : ''}`);
  }
  return r.status === 204 ? (undefined as T) : r.json();
}

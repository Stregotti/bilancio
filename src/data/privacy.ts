// Cifre nascoste: interruttore globale (per dispositivo) che maschera gli importi a schermo.
// All'apertura dell'app: come le hai lasciate l'ultima volta (predefinito), sempre visibili o sempre nascoste.
import { useSyncExternalStore } from 'react';

export type AvvioCifre = 'ultima' | 'visibili' | 'nascoste';
const CHIAVE_AVVIO = 'bilancio.cifreAvvio';
const CHIAVE_ULTIMA = 'bilancio.cifreUltime';
const CHIAVE_VECCHIA = 'bilancio.cifreNascoste'; // versione precedente: '1' = sempre nascoste
const ascoltatori = new Set<() => void>();
const leggi = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const scrivi = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* memoria non disponibile */ } };

export function avvioCifre(): AvvioCifre {
  const v = leggi(CHIAVE_AVVIO);
  if (v === 'ultima' || v === 'visibili' || v === 'nascoste') return v;
  return leggi(CHIAVE_VECCHIA) === '1' ? 'nascoste' : 'ultima';
}
export function impostaAvvioCifre(v: AvvioCifre) {
  scrivi(CHIAVE_AVVIO, v);
  if (v !== 'ultima') impostaNascoste(v === 'nascoste'); else avvisa();
}

let nascosto = (() => { const a = avvioCifre(); return a === 'ultima' ? leggi(CHIAVE_ULTIMA) === '1' : a === 'nascoste'; })();
const avvisa = () => ascoltatori.forEach((f) => f());

export const cifreNascoste = () => nascosto;
/** Mostra o nasconde le cifre e lo ricorda per la prossima apertura. */
export function impostaNascoste(v: boolean) { nascosto = v; scrivi(CHIAVE_ULTIMA, v ? '1' : '0'); avvisa(); }
export const alternaCifre = () => impostaNascoste(!nascosto);
/** Quando l'app si blocca di nuovo (rientro dopo il secondo piano): applica la regola di apertura. */
export function applicaAvvioCifre() { const a = avvioCifre(); if (a !== 'ultima') impostaNascoste(a === 'nascoste'); }

const iscrivi = (f: () => void) => { ascoltatori.add(f); return () => { ascoltatori.delete(f); }; };
export function useCifreNascoste(): boolean {
  return useSyncExternalStore(iscrivi, cifreNascoste, cifreNascoste);
}
export function useAvvioCifre(): AvvioCifre {
  return useSyncExternalStore(iscrivi, avvioCifre, avvioCifre);
}

export const MASCHERA = '••••';
/** Maschera un numero già formattato se le cifre sono nascoste. */
export const cifra = (testo: string) => (nascosto ? MASCHERA : testo);

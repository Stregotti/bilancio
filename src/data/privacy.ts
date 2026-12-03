// Cifre nascoste: interruttore globale (per dispositivo) che maschera gli importi a schermo.
import { useSyncExternalStore } from 'react';

const CHIAVE_DEFAULT = 'bilancio.cifreNascoste';
const ascoltatori = new Set<() => void>();

export function nascostiPerDefault(): boolean {
  try { return localStorage.getItem(CHIAVE_DEFAULT) === '1'; } catch { return false; }
}
export function impostaDefaultNascosti(v: boolean) {
  try { localStorage.setItem(CHIAVE_DEFAULT, v ? '1' : '0'); } catch { /* memoria non disponibile */ }
  avvisa();
}

let nascosto = nascostiPerDefault();
const avvisa = () => ascoltatori.forEach((f) => f());

export const cifreNascoste = () => nascosto;
export function impostaNascoste(v: boolean) { nascosto = v; avvisa(); }
export const alternaCifre = () => impostaNascoste(!nascosto);

const iscrivi = (f: () => void) => { ascoltatori.add(f); return () => { ascoltatori.delete(f); }; };
export function useCifreNascoste(): boolean {
  return useSyncExternalStore(iscrivi, cifreNascoste, cifreNascoste);
}
export function useDefaultNascosti(): boolean {
  return useSyncExternalStore(iscrivi, nascostiPerDefault, nascostiPerDefault);
}

export const MASCHERA = '••••';
/** Maschera un numero già formattato se le cifre sono nascoste. */
export const cifra = (testo: string) => (nascosto ? MASCHERA : testo);

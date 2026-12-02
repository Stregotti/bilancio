// Unione tra dati del telefono e dati del foglio Google: vince la modifica più recente.
import type { Movimento } from './types';

export interface MovimentoRemoto { m: Movimento; riga: number } // riga del foglio (1 = intestazioni)

export interface EsitoUnione {
  risultato: Movimento[]; // movimenti da tenere sul telefono
  daAggiornare: { riga: number; m: Movimento }[]; // righe del foglio da sovrascrivere
  daAggiungere: Movimento[]; // movimenti nuovi da accodare al foglio
}

export function unisciMovimenti(locali: Movimento[], remoti: MovimentoRemoto[]): EsitoUnione {
  const perId = new Map<string, MovimentoRemoto>();
  for (const r of remoti) {
    const gia = perId.get(r.m.id);
    // Se un id compare due volte nel foglio (copia-incolla a mano), vale la versione più recente.
    if (!gia || r.m.modificatoIl > gia.m.modificatoIl) perId.set(r.m.id, r);
  }
  const visti = new Set<string>();
  const risultato: Movimento[] = [];
  const daAggiornare: EsitoUnione['daAggiornare'] = [];
  const daAggiungere: Movimento[] = [];

  for (const l of locali) {
    visti.add(l.id);
    const r = perId.get(l.id);
    if (!r) { risultato.push(l); daAggiungere.push(l); continue; }
    if (l.modificatoIl > r.m.modificatoIl) { risultato.push(l); daAggiornare.push({ riga: r.riga, m: l }); }
    else risultato.push(r.m);
  }
  for (const [id, r] of perId) if (!visti.has(id)) risultato.push(r.m);
  return { risultato, daAggiornare, daAggiungere };
}

// Per conti, categorie, budget e impostazioni vince l'intera raccolta modificata più di recente.
export type Vincitore = 'locale' | 'remoto' | 'pari';
export function confrontaRaccolta(localeModificato: string | undefined, remotoModificato: string | undefined, localeVuoto: boolean, remotoVuoto: boolean): Vincitore {
  if (remotoVuoto) return localeVuoto ? 'pari' : 'locale';
  if (localeVuoto) return 'remoto';
  const l = localeModificato ?? '', r = remotoModificato ?? '';
  return l > r ? 'locale' : l < r ? 'remoto' : 'pari';
}

// Dati di esempio inventati, per provare l'app. Nessun dato reale.
import type { Budget, Conto, Movimento } from './types';
import { categorieDefault } from './defaults';
import { IMPOSTAZIONI_DEFAULT } from './types';
import { idBudget, isoData } from './calc';
import type { Stato } from './store';

export function datiEsempio(): Omit<Stato, 'pronto' | 'meta' | 'drive' | 'daInviare'> {
  const categorie = categorieDefault();
  const ora = new Date();
  const inizio = new Date(ora.getFullYear(), ora.getMonth() - 2, 1);
  const apertura = isoData(inizio);
  const conto = (id: string, nome: string, tipo: Conto['tipo'], saldo: number, colore: string, extra: Partial<Conto> = {}): Conto => ({
    id, nome, tipo, saldoIniziale: saldo, dataSaldoIniziale: apertura, liquidita: tipo !== 'carta', nelPatrimonio: true, attivo: true, ordine: 0, colore, ...extra,
  });
  const conti: Conto[] = [
    conto('c-principale', 'Conto principale', 'cc', 6200, '#0E5E5A'),
    conto('c-deposito', 'Conto deposito', 'deposito', 3000, '#3B4A9C'),
    conto('c-carta-a', 'Carta A', 'carta', 0, '#9C3B3B', { contoAddebitoId: 'c-principale', giornoChiusura: 8, giornoAddebito: 17, liquidita: false }),
    conto('c-carta-b', 'Carta B', 'carta', 0, '#7A3E8E', { contoAddebitoId: 'c-principale', giornoChiusura: 27, giornoAddebito: 9, addebitoMeseSuccessivo: true, liquidita: false }),
    conto('c-contanti', 'Contanti', 'contanti', 120, '#4F6B2B'),
    conto('c-comune', 'Conto comune (Famiglia)', 'cc', 0, '#5B6169', { nelPatrimonio: false, liquidita: false }),
  ].map((c, i) => ({ ...c, ordine: i }));

  // Generatore pseudo-casuale deterministico.
  let seme = 7;
  const rnd = () => ((seme = (seme * 16807) % 2147483647) / 2147483647);
  const movimenti: Movimento[] = [];
  const add = (data: Date, tipo: Movimento['tipo'], importo: number, contoId: string, extra: Partial<Movimento> = {}) => {
    const t = new Date().toISOString();
    movimenti.push({ id: `es-${movimenti.length}`, data: isoData(data), tipo, importo: Math.round(importo * 100) / 100, contoId, creatoIl: t, modificatoIl: t, ...extra });
  };
  const quotidiane: [string, number, string][] = [
    ['s-alimentari', 45, 'Supermercato'], ['s-cene', 60, 'Ristorante'], ['s-carburante', 55, 'Distributore'],
    ['s-uscite', 25, 'Bar'], ['s-pranzi-di-lavoro', 14, 'Pranzo'], ['s-non-alimentari', 30, 'Drogheria'],
    ['s-abbonamenti-digitali', 12, 'Abbonamento musica'], ['s-spese-mediche', 22, 'Farmacia'],
  ];
  for (let d = new Date(inizio); d <= ora; d.setDate(d.getDate() + 1)) {
    const giorno = new Date(d);
    if (giorno.getDate() === 27) add(giorno, 'entrata', 2400 + Math.round(rnd() * 150), 'c-principale', { categoriaId: 'e-paga-lavoro', descrizione: 'Stipendio' });
    if (giorno.getDate() === 1) add(giorno, 'spesa', 750, 'c-principale', { categoriaId: 's-mutuo', descrizione: 'Rata mutuo' });
    if (giorno.getDate() === 28) add(giorno, 'giroconto', 500, 'c-principale', { contoDestId: 'c-comune', causale: 'contributo_famiglia', descrizione: 'Contributo mensile' });
    if (giorno.getDate() === 12) add(giorno, 'spesa', 70 + rnd() * 40, 'c-principale', { categoriaId: 's-elettricita', descrizione: 'Bolletta luce' });
    if (giorno.getDate() === 20) add(giorno, 'spesa', 35, 'c-principale', { categoriaId: 's-telefono-e-tv', descrizione: 'Telefono e TV' });
    const n = Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const [cat, media, desc] = quotidiane[Math.floor(rnd() * quotidiane.length)];
      const contoId = rnd() < 0.5 ? 'c-carta-a' : rnd() < 0.6 ? 'c-carta-b' : 'c-contanti';
      const comune = cat === 's-alimentari' && rnd() < 0.4;
      add(giorno, 'spesa', media * (0.5 + rnd()), contoId, { categoriaId: cat, descrizione: desc, ...(comune ? { comune: true, quotaComune: 1, statoComune: 'da_rimborsare' as const } : {}) });
    }
  }

  const anno = ora.getFullYear();
  const mensile = (v: number) => Array(12).fill(v);
  const budget: Budget[] = [
    ['macro', 'Casa', 900], ['macro', 'Personali', 600], ['macro', 'Automobile', 150], ['macro', 'Speciali', 150],
    ['macro', 'Tecnologia', 60], ['macro', 'Formazione', 100], ['macro', 'Altre', 100],
    ['sotto', 's-alimentari', 300], ['sotto', 's-cene', 120], ['sotto', 's-carburante', 120],
  ].map(([livello, chiave, v]) => ({ id: idBudget(anno, livello as 'macro' | 'sotto', chiave as string), anno, livello: livello as 'macro' | 'sotto', chiave: chiave as string, mensile: mensile(v as number) }));

  return { movimenti, conti, categorie, budget, impostazioni: { ...IMPOSTAZIONI_DEFAULT, giornoInizioPeriodo: 5, contoPredefinitoId: 'c-carta-a' } };
}

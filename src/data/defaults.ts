import type { Categoria } from './types';

// Albero categorie di partenza. Le categorie personali vere arriveranno dall'import dell'Excel
// (che resta sul Drive dell'utente): questo repository è pubblico e non contiene dati personali.
const SPESE: Record<string, string[]> = {
  Automobile: ['Carburante', 'Lavaggio', 'Canone', 'Parcheggi', 'Multe', 'Riparazioni', 'Pedaggi', 'Altro auto'],
  Casa: ['Mutuo', 'Spese condominiali', 'Affitto / BnB', 'Elettricità', 'Telefono e TV', 'Gas', 'Acqua', 'Tasse casa', 'Arredo', 'Consumabili', 'Altro casa'],
  Formazione: ['Corsi', 'Libri', 'Abbonamenti', 'Palestra', 'Altro formazione'],
  Personali: ['Uscite', 'Uscite amici', 'Cene', 'Cene amici', 'Barbiere', 'Spese mediche', 'Pranzi di lavoro', 'Alimentari', 'Non alimentari', 'Vestiti', 'Altro personali'],
  Speciali: ['Vacanze', 'Gite', 'Viaggi famiglia', 'Regali', 'Altro speciali'],
  Tecnologia: ['Computer', 'Cellulare', 'Abbonamenti digitali', 'Stampante', 'Altro tecnologia'],
  Altre: ['Cancelleria', 'Giornali', 'Beneficenza', 'Finanziamenti', 'Assicurazioni', 'Trading', 'Lotterie', 'Ammanchi'],
};

const ENTRATE = ['Paga lavoro', 'Tredicesima', 'Trasferte', 'Rimborsi lavoro', 'Bonus / Premi', 'Consulting Calls', 'Rimborsi fiscali', 'Mance', 'Altri redditi', 'Proventi finanziari'];

// Voce di Cash Flow per macro-categoria (personalizzabile in seguito per singola voce).
const CASHFLOW: Record<string, string> = {
  Automobile: 'Auto', Casa: 'Bollette e casa', Formazione: 'Spese personali', Personali: 'Spese personali',
  Speciali: 'Vacanze e gite', Tecnologia: 'Spese personali', Altre: 'Altre spese',
};

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function categorieDefault(): Categoria[] {
  const out: Categoria[] = [];
  let ordine = 0;
  for (const [macro, nomi] of Object.entries(SPESE)) {
    for (const nome of nomi) {
      const voce = nome === 'Mutuo' || nome === 'Spese condominiali' ? 'Mutuo e sp. cond.' : CASHFLOW[macro];
      out.push({ id: `s-${slug(nome)}`, tipo: 'spesa', macro, nome, voceCashFlow: voce, attiva: true, ordine: ordine++ });
    }
  }
  for (const nome of ENTRATE) {
    const voce = nome === 'Paga lavoro' ? 'Stipendio' : nome === 'Tredicesima' ? 'Tredicesima' : nome === 'Bonus / Premi' ? 'Bonus / premi' : nome.startsWith('Rimborsi') ? 'Rimborsi' : 'Altre entrate';
    out.push({ id: `e-${slug(nome)}`, tipo: 'entrata', macro: 'Entrate', nome, voceCashFlow: voce, attiva: true, ordine: ordine++ });
  }
  return out;
}

export const COLORI_CONTO = ['#0E5E5A', '#3B4A9C', '#8A5300', '#7A3E8E', '#1F6FB2', '#4F6B2B', '#9C3B3B', '#5B6169'];

// Categorie aggiunte in versioni successive dell'app: inserite una volta nei dati esistenti.
export const CATEGORIE_NUOVE: Categoria[] = [
  { id: 'e-tredicesima', tipo: 'entrata', macro: 'Entrate', nome: 'Tredicesima', voceCashFlow: 'Tredicesima', attiva: true, ordine: -1 },
];

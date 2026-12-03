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

// ---------- Contabilità di Famiglia ----------
// Albero di partenza della Famiglia (modificabile in Altro → Categorie). Le entrate "Contributo …" sono una per
// componente della famiglia: il nome viene dalle impostazioni (Famiglia → componenti).
const SPESE_FAMIGLIA: Record<string, string[]> = {
  Casa: ['Mutuo', 'Spese condominiali', 'Utenze', 'Manutenzione', 'Assicurazione casa', 'Tasse casa'],
  'Arredo e lavori': ['Arredamento', 'Elettrodomestici', 'Lavori e ristrutturazione', 'Materiali'],
  Figli: ['Asilo e scuola', 'Baby-sitter', 'Abbigliamento figli', 'Salute figli', 'Risparmio figli', 'Altro figli'],
  'Acquisto casa': ['Caparre e acconti', 'Agenzia immobiliare', 'Notaio e imposte', 'Spese del mutuo'],
  Altre: ['Spese bancarie', 'Regali e cerimonie', 'Altre spese'],
};
const CASHFLOW_FAMIGLIA: Record<string, string> = {
  Casa: 'Casa', 'Arredo e lavori': 'Arredo e lavori', Figli: 'Figli', 'Acquisto casa': 'Acquisto casa', Altre: 'Altre spese',
};
const ENTRATE_FAMIGLIA = ['Assegno unico', 'Regali ricevuti', 'Interessi', 'Altre entrate'];

export const idContributo = (membroId: string) => `fe-contributo-${membroId}`;

export function categorieFamigliaDefault(membri: { id: string; nome: string }[] = [{ id: 'm1', nome: 'componente 1' }, { id: 'm2', nome: 'componente 2' }]): Categoria[] {
  const out: Categoria[] = [];
  let ordine = 0;
  for (const [macro, nomi] of Object.entries(SPESE_FAMIGLIA)) {
    for (const nome of nomi) out.push({ id: `fs-${slug(nome)}`, tipo: 'spesa', macro, nome, voceCashFlow: CASHFLOW_FAMIGLIA[macro], attiva: true, ordine: ordine++, ...(macro === 'Acquisto casa' ? { capitalizzata: true } : {}) });
  }
  for (const m of membri) out.push({ id: idContributo(m.id), tipo: 'entrata', macro: 'Entrate', nome: `Contributo ${m.nome}`, voceCashFlow: 'Contributi', attiva: true, ordine: ordine++ });
  for (const nome of ENTRATE_FAMIGLIA) out.push({ id: `fe-${slug(nome)}`, tipo: 'entrata', macro: 'Entrate', nome, voceCashFlow: 'Altre entrate', attiva: true, ordine: ordine++ });
  return out;
}

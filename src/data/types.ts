// Modello dati (specifiche v0.1, sezione 3). Importi sempre positivi: il segno lo dà il tipo.
// Eccezione: le rettifiche sono importi negativi dentro una sottocategoria di spesa.

export type TipoMovimento = 'spesa' | 'entrata' | 'giroconto';

export interface Movimento {
  id: string;
  data: string; // AAAA-MM-GG
  tipo: TipoMovimento;
  importo: number;
  contoId: string;
  contoDestId?: string; // solo giroconti
  categoriaId?: string; // spese ed entrate
  causale?: 'contributo_famiglia' | 'addebito_carta' | 'prelievo' | 'altro' | 'investimento' | 'disinvestimento' | 'conguaglio' | 'conguaglio_famiglia' | 'rimborso_componente' | 'restituzione_contributo' | 'dalla_famiglia' | 'contributo_componente' | 'estinzione'; // estinzione: rimborso anticipato di un debito (esce dal conto, riduce il debito) // giroconti (restituzione_contributo: entrata negativa della Famiglia)
  conguaglioId?: string; // personale: il conguaglio della Famiglia a cui corrisponde il bonifico
  posizioneId?: string; // investimento / disinvestimento: la posizione del Patrimonio
  descrizione?: string;
  note?: string;
  comune?: boolean; // spesa comune pagata con soldi personali
  quotaComune?: number; // 0–1
  statoComune?: 'da_rimborsare' | 'rimborsata' | 'contributo'; // contributo: non rimborsata, vale come contributo alla Famiglia
  categoriaFamigliaId?: string; // spesa comune: categoria nella contabilità di Famiglia
  contoFamigliaId?: string;     // contributo alla Famiglia: conto della Famiglia su cui arriva
  rifBanca?: string;   // impronta della riga del file della banca da cui viene (evita doppioni)
  testoBanca?: string; // descrizione originale della banca
  creatoIl: string;
  modificatoIl: string;
  eliminato?: boolean;
  autore?: string; // Famiglia: componente che l'ha registrato (id del membro)
}

export type TipoConto = 'cc' | 'carta' | 'contanti' | 'deposito' | 'temporaneo';

export interface Conto {
  id: string;
  nome: string;
  tipo: TipoConto;
  istituto?: string;
  saldoIniziale: number;
  dataSaldoIniziale: string;
  ultime4?: string;
  logoUrl?: string;
  contoAddebitoId?: string; // carte
  giornoChiusura?: number; // carte: 1–31 (31 = ultimo giorno del mese)
  giornoAddebito?: number; // carte
  addebitoMeseSuccessivo?: boolean; // carte
  liquidita: boolean; // entra nella cassa del Cash Flow
  nelPatrimonio: boolean;
  attivo: boolean;
  ordine: number;
  colore: string;
  membro?: string; // Famiglia: conto tecnico "Anticipato da …" di un componente (il saldo negativo è il debito verso di lui)
}

export interface Categoria {
  id: string;
  tipo: 'spesa' | 'entrata';
  macro: string;
  nome: string;
  voceCashFlow?: string;
  capitalizzata?: boolean; // es. acquisto casa: non è una spesa del Conto Economico ma va nel patrimonio
  attiva: boolean;
  ordine: number;
}

export interface Budget {
  id: string; // `${anno}|${livello}|${chiave}`
  anno: number;
  livello: 'macro' | 'sotto';
  chiave: string; // nome macro-categoria oppure id sottocategoria
  mensile: number[]; // 12 importi, gennaio → dicembre
}

// Previsione di Cash Flow per un periodo e una voce: un importo base (una riga per voce e periodo)
// più eventuali partite straordinarie, che si sommano al base solo in quel periodo.
export interface Previsione {
  id: string; // base: `${periodo}|${voce}` · straordinaria: `${periodo}|${voce}|x|${id}`
  periodo: string; // AAAA-MM del mese in cui inizia il periodo
  voce: string; // voce di Cash Flow
  importo: number;
  straordinaria?: boolean;
  nota?: string; // base: perché questo importo · straordinaria: cosa è (es. "premio assicurazione casa")
  data?: string; // AAAA-MM-GG prevista, se nota (es. tredicesima il 20 dicembre)
}

export type Frequenza = 'mensile' | 'bimestrale' | 'trimestrale' | 'semestrale' | 'annuale';

// Spesa, entrata o giroconto che si ripete (mutuo, abbonamenti, asilo, contributo al conto comune…).
export interface Ricorrente {
  id: string;
  descrizione: string;
  tipo: TipoMovimento;
  importo: number;
  contoId: string;
  contoDestId?: string;
  categoriaId?: string;
  causale?: Movimento['causale'];
  frequenza: Frequenza;
  inizio: string; // prima scadenza AAAA-MM-GG (il giorno del mese viene da qui)
  fine?: string;
  automatica: boolean; // true: il movimento si crea da solo; false: arriva in Home da confermare
  saltate?: string; // date saltate, separate da virgola
  attiva: boolean;
}

// Nota integrativa: istruzioni, criteri e note libere, eventualmente collegate a qualcosa.
export type CollegamentoNota = 'nessuno' | 'movimento' | 'conto' | 'categoria' | 'periodo';
export interface Nota {
  id: string;
  titolo: string;
  testo: string;
  collegamento: CollegamentoNota;
  collegatoA?: string; // id di movimento / conto / categoria, oppure AAAA-MM per un mese
  fissata?: boolean;   // istruzioni e criteri: in cima all'elenco
  creatoIl: string;
  modificatoIl: string;
  eliminato?: boolean;
}

// ---------- Patrimonio (fase 2) ----------
export type ClassePatrimonio = 'investimenti' | 'startup' | 'previdenza' | 'immobiliare' | 'debito' | 'altro';
export interface Valorizzazione { data: string; valore: number; capitale?: number }
/** Mutuo o prestito a rate costanti (alla francese): il debito residuo si calcola dalla data. */
export interface EstinzioneParziale { data: string; importo: number; riduce: 'rata' | 'durata' } // rimborso anticipato di capitale
export interface PianoRate { importo: number; tassoAnnuo: number; numeroRate: number; rata: number; primaRata: string /* AAAA-MM-GG */; estinzioni?: EstinzioneParziale[] }

export interface Posizione {
  id: string;
  nome: string;
  classe: ClassePatrimonio;
  tipo?: string;          // es. Azioni, ETF, Obbligazioni, Gestione patrimoniale, Fondo pensione, Abitazione, Mutuo
  emittente?: string;
  isin?: string;
  piattaforma?: string;   // es. banca o portale dove si trova
  rischio?: string;
  svincolabile?: boolean; // conta nella "disponibilità"
  vincolataPer?: string;  // es. un figlio: esclusa dalle quote personali
  statoStartup?: 'viva' | 'osservazione' | 'compromessa';
  capitale?: number;      // versato netto (resta fisso tra una valorizzazione e l'altra)
  valore?: number;        // ultima valorizzazione
  dataValore?: string;
  storico?: Valorizzazione[];
  piano?: PianoRate;              // debiti: piano di ammortamento
  collegataA?: string;            // debiti: id dell'immobile
  categoriaRataId?: string;       // debiti: categoria delle rate (la quota capitale non è una spesa)
  separaRateDal?: string;         // da questa data la rata si divide in capitale e interessi
  rifImport?: string;             // nome usato nei file da importare (es. nome del portafoglio nel CSV)
  chiusa?: boolean;
  dataChiusura?: string;
  operazioni?: OperazionePosizione[]; // acquisti, vendite, azzeramenti collegati ai conti
  // Titoli a reddito fisso (obbligazioni, titoli di Stato, buoni postali, conti deposito vincolati)
  scadenza?: string;              // AAAA-MM-GG
  rendimento?: number;            // rendimento annuo lordo in % (es. 3.25): cedola o rendimento a scadenza
  tassoTipo?: 'fisso' | 'variabile';
  cedola?: 'annuale' | 'semestrale' | 'trimestrale' | 'mensile' | 'a scadenza';
  contoRimborsoId?: string;       // alla scadenza il rimborso è previsto nel Cash Flow su questo conto
  note?: string;
  ordine?: number;
  creatoIl: string;
  modificatoIl: string;
  eliminato?: boolean;
}

export interface Impostazioni {
  giornoInizioPeriodo: number; // 1–31
  obiettivoRisparmio: number; // 0–1
  contoPredefinitoId?: string;
  pmlUsaPeriodo: boolean; // Conto Economico e budget per periodo invece che per mese solare
  importBanca?: import('../importa/banca').ImpostazioniImport;
  membri?: { id: string; nome: string }[]; // Famiglia: i componenti (per contributi e anticipi)
  quote?: Record<string, number>; // Famiglia: ripartizione delle spese anticipate tra i componenti (default in parti uguali)
  sogliaConguaglio?: number; // Famiglia: sbilancio tra i componenti oltre il quale compare in Da fare
  membroId?: string; // Personale: quale componente della Famiglia sono io // formati dei file, regole di classificazione
  nonDoppioni?: string[]; // Famiglia: coppie di movimenti segnate come «non sono doppioni» (id1|id2)
  ntfyTopic?: string; // Personale: argomento ntfy per le notifiche sul telefono (lo stesso dello script delle email)
  avvisoSaldo?: { contoId: string; soglia: number }; // Personale: avvisa se prima dello stipendio il conto rischia di scendere sotto la soglia
  avvisoBudget?: boolean; // Personale: avvisa quando una spesa fa superare il budget del mese
}

export const IMPOSTAZIONI_DEFAULT: Impostazioni = {
  giornoInizioPeriodo: 1,
  obiettivoRisparmio: 0.2,
  pmlUsaPeriodo: false,
};

// Spesa proposta da un'email (bolletta, avviso di addebito…): la scrive nel foglio lo script di Gmail, l'utente
// la conferma (diventa un movimento) o la scarta.
export interface Proposta {
  id: string;            // id del messaggio Gmail
  ricevutaIl: string;    // data e ora dell'email
  mittente: string;      // nome del fornitore (es. dalla regola dello script)
  oggetto?: string;
  importo?: number;      // se lo script non l'ha trovato, va scritto a mano
  scadenza?: string;     // AAAA-MM-GG: data prevista dell'addebito
  contabilita?: 'personale' | 'famiglia'; // suggerita dalla regola
  categoriaSuggerita?: string; // nome della categoria suggerita
  contoSuggerito?: string;     // nome del conto suggerito
  stato: 'nuova' | 'accettata' | 'scartata';
  movimentoId?: string;
  link?: string;         // apre l'email in Gmail
  riga?: number;         // riga nel foglio (solo sul telefono)
}

// Operazione su una posizione del Patrimonio. Acquisto e vendita muovono un conto (giroconto «investimento» /
// «disinvestimento», fuori dal Bilancio); l'azzeramento (fallimento) no. realizzato = incassato − capitale venduto.
export interface OperazionePosizione {
  id: string;
  data: string;
  tipo: 'acquisto' | 'vendita' | 'azzeramento' | 'estinzione';
  importo: number;        // pagato (acquisto) o incassato netto (vendita); 0 per l'azzeramento
  contoId?: string;
  movimentoId?: string;
  realizzato?: number;    // vendita e azzeramento: guadagno (+) o perdita (−) rispetto al capitale
  prima: Pick<Posizione, 'capitale' | 'valore' | 'dataValore' | 'chiusa' | 'dataChiusura' | 'piano'>; // per annullare
}

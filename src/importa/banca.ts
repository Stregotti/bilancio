// Import dei movimenti da file della banca (CSV / Excel): riconoscimento del formato, pulizia delle
// descrizioni, proposta di classificazione (regole apprese), doppioni e dati per la verifica del saldo.
import type { Categoria, Conto, Movimento, TipoMovimento } from '../data/types';
import { dataDaSeriale, type CellaLetta, type Tabella } from './leggiFile';

// ---------- Tipi ----------
export interface Mappatura {
  firma: string;          // intestazioni del file, per riconoscerlo la volta dopo
  nome: string;           // es. "Formato riconosciuto" o il nome scelto dall'utente
  colData: number;
  colValuta?: number;
  colImporto?: number;    // importo con segno…
  colEntrate?: number;    // …oppure due colonne separate
  colUscite?: number;
  colDescrizione: number;
  colTipo?: number;       // tipo di operazione indicato dalla banca
  colCategoria?: number;  // categoria assegnata dalla banca, se il file ce l'ha
  invertiSegno?: boolean; // es. estratti conto delle carte, dove le spese sono positive
  contoId?: string;       // ultimo conto usato con questo formato
  aCapo40?: boolean;      // descrizioni spezzate in righe da 40 caratteri
  ordineData?: 'gma' | 'mga'; // date testuali giorno/mese/anno (italiano) o mese/giorno/anno (americano)
  colRiferimento?: number;    // identificativo univoco della transazione, se il file ce l'ha
  colNumeroCarta?: number;    // numero (mascherato) della carta, per riconoscere il conto
}

export type Azione = TipoMovimento | 'salta';
export interface Regola {
  chiave: string;
  controparte: string;    // normalizzata, per riconoscere lo stesso esercente con causali diverse
  azione: Azione;
  categoriaId?: string;
  contoAltroId?: string;  // giroconti: l'altro conto
  causale?: Movimento['causale'];
  descrizione?: string;
  usataIl: string;
}

export interface ImpostazioniImport {
  mappature: Mappatura[];
  regole: Regola[];
  categorieBanca: Record<string, string>; // categoria della banca → id categoria dell'app
  contiPerFile?: Record<string, string>;  // numero di conto o carta trovato nel file → id del conto
}

export interface RigaBanca {
  n: number;
  data: string;           // data reale dell'operazione (es. pagamento con carta)
  dataContabile: string;  // data in cui la banca l'ha registrata
  importo: number;        // con segno: positivo entrata, negativo uscita
  testo: string;          // descrizione completa
  tipoBanca?: string;
  categoriaBanca?: string;
  controparte: string;    // esercente, beneficiario o ordinante, ripulito
  causaleBanca?: string;
  chiave: string;
  rif: string;            // impronta univoca: evita di importare due volte la stessa riga
}

export interface Classificazione {
  azione: Azione;
  categoriaId?: string;
  contoAltroId?: string;
  causale?: Movimento['causale'];
  descrizione: string;
  origine: 'regola' | 'banca' | 'automatica' | 'manuale' | 'nessuna';
}

export interface FileBanca {
  mappatura: Mappatura;
  righe: RigaBanca[];
  saldoFinale?: number;
  dataSaldo?: string;     // AAAA-MM-GG del saldo finale indicato nel file
  identificativo?: string; // numero di conto o carta indicato nel file (mascherato)
  nota?: string;
}

// ---------- Utilità ----------
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function leggiData(v: CellaLetta, ordine: 'gma' | 'mga' = 'gma'): string | null {
  if (v instanceof Date) return iso(v);
  if (typeof v === 'number' && v > 20000 && v < 80000) return iso(dataDaSeriale(v));
  if (typeof v !== 'string') return null;
  let m = v.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = v.trim().match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})\b/);
  if (m) {
    const a = m[3].length === 2 ? `20${m[3]}` : m[3];
    const [g, me] = ordine === 'mga' ? [m[2], m[1]] : [m[1], m[2]];
    if (Number(me) < 1 || Number(me) > 12 || Number(g) < 1 || Number(g) > 31) return null;
    return `${a}-${me.padStart(2, '0')}-${g.padStart(2, '0')}`;
  }
  return null;
}

export function leggiImporto(v: CellaLetta): number | null {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return null;
  let t = v.replace(/[€\s]|EUR/gi, '').replace(/[−–]/g, '-');
  if (!t || !/\d/.test(t)) return null;
  const neg = /^\(.*\)$/.test(t); t = t.replace(/[()]/g, '');
  // Il separatore decimale è l'ultimo tra "," e "." seguito da 1–2 cifre.
  const ultimo = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'));
  if (ultimo >= 0 && /^\d{1,2}$/.test(t.slice(ultimo + 1))) t = t.slice(0, ultimo).replace(/[.,']/g, '') + '.' + t.slice(ultimo + 1);
  else t = t.replace(/[.,']/g, '');
  const n = Number(t);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z\s]/g, ' ').replace(/\b(srl|spa|s r l|s p a|snc|sas|srls)\b/g, ' ').replace(/\s+/g, ' ').trim();

const maiuscole = (s: string) => s.toLowerCase().replace(/(^|[\s'(.\-/*])([a-zà-ú])/g, (_, a: string, b: string) => a + b.toUpperCase()).replace(/\b(Srl|Spa|Snc|Sas|Srls)\b/g, (x) => x.toUpperCase());

function impronta(s: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c, 2654435761) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}

// ---------- Riconoscimento del formato ----------
const trova = (intest: string[], ...nomi: RegExp[]) => {
  for (const re of nomi) { const i = intest.findIndex((h) => re.test(h)); if (i >= 0) return i; }
  return undefined;
};

/** Cerca la riga di intestazione: la prima con almeno 3 testi seguita da una riga con una data. */
export function rigaIntestazione(t: Tabella): number {
  for (let r = 0; r < Math.min(t.length - 1, 60); r++) {
    const testi = (t[r] ?? []).filter((c) => typeof c === 'string' && c.trim() && !/^\d/.test(c)).length;
    if (testi >= 3 && (t[r + 1] ?? []).some((c) => leggiData(c) !== null)) return r;
  }
  return 0;
}

export const firmaDi = (t: Tabella, r: number) => (t[r] ?? []).map((c) => String(c ?? '').trim().toLowerCase()).join('|');

/** Ordine delle date testuali nella colonna: se un primo numero supera 12 è giorno/mese, se lo supera il secondo è mese/giorno. */
export function ordineDate(t: Tabella, r: number, col: number): 'gma' | 'mga' {
  for (const x of t.slice(r + 1)) {
    const m = typeof x?.[col] === 'string' ? (x[col] as string).match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-]\d{2,4}/) : null;
    if (!m) continue;
    if (Number(m[1]) > 12) return 'gma';
    if (Number(m[2]) > 12) return 'mga';
  }
  return 'gma';
}

/** Numero di conto o di carta indicato nel file (in testa o in una colonna), per proporre il conto giusto. */
export function identificativoFile(t: Tabella, r: number, mp: Mappatura): string | undefined {
  if (mp.colNumeroCarta !== undefined) {
    const v = t.slice(r + 1).map((x) => String(x?.[mp.colNumeroCarta!] ?? '').trim()).find((x) => /\d{3,}/.test(x));
    if (v) return v.replace(/[^\d]/g, '').slice(-5);
  }
  for (const riga of t.slice(0, r)) {
    const testo = riga.filter((c) => c !== null).join(' ');
    const m = testo.match(/(?:conto corrente|numero (?:di )?(?:conto|carta)|iban)\s*:?\s*([\dX*\- ]{4,})/i) ?? testo.match(/^[X*]{2,}[\dX*\-]*?(\d{4,})$/i);
    if (m) { const d = m[1].replace(/[^\d]/g, ''); if (d.length >= 4) return d.slice(-5); }
  }
  return undefined;
}

/** Mappatura proposta: da quelle salvate, da un formato noto o indovinata dalle intestazioni. */
export function proponiMappatura(t: Tabella, salvate: Mappatura[]): { mappatura: Mappatura; riga: number; nota?: string; certa: boolean } {
  const r = rigaIntestazione(t);
  const firma = firmaDi(t, r);
  const nota = t.slice(0, r).map((x) => x.filter((c) => c !== null && c !== '').join(' ')).find((x) => /^nota/i.test(x));
  const salvata = salvate.find((m) => m.firma === firma);
  if (salvata) return { mappatura: { ...salvata, ordineData: ordineDate(t, r, salvata.colData) }, riga: r, nota, certa: true };
  const h = (t[r] ?? []).map((c) => String(c ?? '').trim().toLowerCase());
  if (h.includes('data_operazione') && h.includes('descrizione_completa')) {
    return {
      riga: r, nota, certa: true,
      mappatura: {
        firma, nome: 'Formato riconosciuto', aCapo40: true,
        colData: h.indexOf('data_operazione'), colValuta: trova(h, /^data_valuta$/), colEntrate: trova(h, /^entrate$/), colUscite: trova(h, /^uscite$/),
        colDescrizione: h.indexOf('descrizione_completa'), colTipo: trova(h, /^descrizione$/), colCategoria: trova(h, /^moneymap$/),
      },
    };
  }
  if (h.includes('compare sul tuo estratto conto come') && h.includes('riferimento')) {
    const colData = h.indexOf('data');
    return {
      riga: r, nota, certa: true,
      mappatura: {
        firma, nome: 'Formato riconosciuto (carta)', colData, colImporto: h.indexOf('importo'), invertiSegno: true,
        colDescrizione: h.indexOf('descrizione'), colCategoria: trova(h, /^dettagli completi$/),
        colRiferimento: h.indexOf('riferimento'), colNumeroCarta: trova(h, /^numero di carta$/), ordineData: ordineDate(t, r, colData),
      },
    };
  }
  const colData = trova(h, /data.*(oper|contab)/, /^data$/, /date/, /data/) ?? 0;
  const colEntrate = trova(h, /entrat|avere|accredit|^credit/);
  const colUscite = trova(h, /uscit|^dare|addebit|^debit/);
  return {
    riga: r, nota, certa: false,
    mappatura: {
      firma, nome: 'Formato personalizzato', colData, ordineData: ordineDate(t, r, colData),
      colRiferimento: trova(h, /riferimento|reference|id transazione/), colNumeroCarta: trova(h, /numero (di )?carta|card number/),
      colValuta: trova(h, /valuta/),
      colImporto: colEntrate !== undefined && colUscite !== undefined ? undefined : trova(h, /importo|amount|ammontare|valore/),
      colEntrate: colEntrate !== undefined && colUscite !== undefined ? colEntrate : undefined,
      colUscite: colEntrate !== undefined && colUscite !== undefined ? colUscite : undefined,
      colDescrizione: trova(h, /descrizione.*(complet|estes)/, /descri/, /causale/, /dettagl/, /operazione/) ?? 1,
      colCategoria: trova(h, /categor/),
    },
  };
}

// ---------- Lettura delle righe ----------
// Alcune banche esportano le descrizioni in righe da 40 caratteri unite da uno spazio, anche a metà
// parola ("fatt ura", "abbonam ento"). Tolgo questi spazi riga per riga. Se una riga iniziava con uno spazio
// (collassato nell'export) lo spazio è vero e lo tengo; se il confine non cade su uno spazio, gli spazi
// doppi dell'originale hanno spostato le righe e mi fermo lì.
const PAROLA_CHIAVE = /^(Addebito|Carta|Ben|Ins|Iban|Cau|Mand|Data|Per|Info|Banca|Dt|Da|TransID|Trn)\b/;
function unisci40(s: string): string {
  let out = s, pos = 40;
  while (pos < out.length && out[pos] === ' ') {
    const dopo = out.slice(pos + 1);
    // Spazio vero se dopo c'è una parola chiave; nei pagamenti Bancomat (il nome dell'esercente inizia sempre
    // al carattere 37) anche se dopo c'è un numero o una parola breve (es. "BAR 12", "AREA DI SERVIZIO").
    const bancomat = pos === 40 && /^Pag\. del \d/i.test(out);
    const vero = PAROLA_CHIAVE.test(dopo) || (bancomat && (/^\d/.test(dopo) || /^(di|del|della|dei|da|il|la|lo|le|al|alla|bar|srl|spa|sas|snc)\b/i.test(dopo)));
    if (!vero) out = out.slice(0, pos) + dopo;
    pos += 40;
  }
  return out;
}

const INDIRIZZO = /\s(?:via|v\.|viale|v\.le|piazza|p\.za|pza|p\.zza|piazzale|corso|c\.so|strada|str\.|loc\.|localita|lungo ?mare|largo|contrada|c da|s\.s\.|ss\d|area di servizio|aut\.|autostrada|centro comm)\b|\s\d{2,}|\s[a-z]\d/i;

export function analizzaDescrizione(testoGrezzo: string, tipoBanca?: string): { controparte: string; causale?: string; dataReale?: string; mandato?: string } {
  const t = testoGrezzo.replace(/\s+/g, ' ').trim();
  const dataDa = (re: RegExp) => { const m = t.match(re); return m ? leggiData(m[1]) ?? undefined : undefined; };
  let m: RegExpMatchArray | null;
  // Bancomat: "Pag. del 01/02/26 ora 10:00 presso: BAR ESEMPIO VIA ROMA 1… Carta N…"
  if ((m = t.match(/presso:\s*(.+?)(?:\s+Carta N|$)/i))) {
    let x = m[1];
    const i = x.search(INDIRIZZO);
    if (i > 2) x = x.slice(0, i);
    return { controparte: maiuscole(x.trim()), dataReale: dataDa(/Pag\. del (\d{2}\/\d{2}\/\d{2,4})/i) };
  }
  // Carta di debito / credito: "NEGOZIO ESEMPIO MILANO IT Carta N. ***** 123 Data operazione 01/02/26"
  if ((m = t.match(/^(.+?)\s+Carta N\.?\s*\*/i))) {
    const x = m[1].replace(/\s+[A-Z]{2}$/, '').replace(/\s+\d{3,}.*$/, '');
    return { controparte: maiuscole(x), dataReale: dataDa(/Data operazione (\d{2}\/\d{2}\/\d{2,4})/i) };
  }
  // Addebito diretto SEPA: "FORNITORE SRL Addebito SDD fattura… Mand 123…"
  if ((m = t.match(/^(.+?)\s+Addebito SDD/i))) {
    return { controparte: maiuscole(m[1]), mandato: t.match(/Mand\s+(\S+)/i)?.[1] };
  }
  // Bonifico in uscita: "Ben: Mario Rossi Ins: … Cau: Rimborso…" / "Beneficiario: X Iban: … Causale: …"
  if ((m = t.match(/^Ben(?:eficiario)?:\s*(.+?)\s+(?:Ins:|Iban:|Data Inserimento)/i))) {
    const cau = t.match(/(?:Cau|Causale):\s*(.+?)(?:\s+Trn:|\s+Transid:|$)/i)?.[1];
    return { controparte: maiuscole(m[1].replace(/,.*$/, '')), causale: cau?.trim() };
  }
  // Bonifico in entrata: "Ord: AZIENDA SPA Ben: … Info-Cli: ACCREDITO STIPENDIO"
  if ((m = t.match(/^Ord(?:inante)?:\s*(.+?)\s+Ben(?:eficiario)?:/i))) {
    const cau = t.match(/(?:Info-Cli|Causale):\s*(.+?)$/i)?.[1];
    return { controparte: maiuscole(m[1].replace(/,.*$/, '')), causale: cau?.trim() };
  }
  // Esercente in un campo a larghezza fissa ("NOME ESERCENTE        CITTÀ"): prendo il nome, senza codici d'ordine.
  const campo = /\S\s{2,}\S/.test(testoGrezzo.trim()) ? testoGrezzo.trim().split(/\s{2,}/)[0] : '';
  const nome = (campo || tipoBanca || t).split(/\s+/).map((w) => w.split('*').filter((p, i) => i === 0 || !(/\d/.test(p) && (p.length >= 5 || /[a-z]/i.test(p)))).join('*'))
    .filter((w) => w && !(/\d/.test(w) && /[a-z]/i.test(w) && w.length >= 5) && !/^\d{6,}$/.test(w)).join(' ').replace(/\*$/, '');
  return { controparte: maiuscole((nome || t).slice(0, 60)) };
}

export function leggiRighe(t: Tabella, rIntest: number, mp: Mappatura, contoId: string): FileBanca {
  const righe: RigaBanca[] = [];
  const conteggio = new Map<string, number>();
  for (let r = rIntest + 1; r < t.length; r++) {
    const x = t[r] ?? [];
    const dataContabile = leggiData(x[mp.colData] ?? null, mp.ordineData);
    if (!dataContabile) continue;
    let importo: number | null;
    if (mp.colImporto !== undefined) importo = leggiImporto(x[mp.colImporto] ?? null);
    else {
      const e = leggiImporto(x[mp.colEntrate ?? -1] ?? null) ?? 0, u = leggiImporto(x[mp.colUscite ?? -1] ?? null) ?? 0;
      importo = Math.abs(e) - Math.abs(u);
    }
    if (importo === null || Math.abs(importo) < 0.005) continue;
    if (mp.invertiSegno) importo = -importo;
    importo = Math.round(importo * 100) / 100;
    let testo = String(x[mp.colDescrizione] ?? '').trim();
    if (mp.aCapo40) testo = unisci40(testo);
    const tipoBanca = mp.colTipo !== undefined ? String(x[mp.colTipo] ?? '').trim() || undefined : undefined;
    const categoriaBanca = mp.colCategoria !== undefined ? String(x[mp.colCategoria] ?? '').trim() || undefined : undefined;
    const a = analizzaDescrizione(testo, tipoBanca);
    const valuta = mp.colValuta !== undefined ? leggiData(x[mp.colValuta] ?? null, mp.ordineData) : null;
    let data = a.dataReale ?? dataContabile;
    if (!a.dataReale && valuta && valuta < dataContabile && /carta|pos|bancomat/i.test(tipoBanca ?? testo)) data = valuta;
    if (data > dataContabile) data = dataContabile;
    const ctrl = norm(a.controparte);
    const generica = !ctrl || ctrl === norm(tipoBanca ?? '');
    const chiave = [
      generica ? norm(tipoBanca || testo.slice(0, 30)) : ctrl,
      a.causale && !generica ? norm(a.causale).split(' ').slice(0, 5).join(' ') : '',
      a.mandato ?? '',
    ].filter(Boolean).join(' · ');
    const riferimento = mp.colRiferimento !== undefined ? String(x[mp.colRiferimento] ?? '').trim() : '';
    const base = riferimento ? `${contoId}|rif|${riferimento}` : `${contoId}|${dataContabile}|${importo.toFixed(2)}|${testo.replace(/\s+/g, ' ').toLowerCase()}`;
    const k = (conteggio.get(base) ?? 0) + 1;
    conteggio.set(base, k);
    righe.push({
      n: righe.length, data, dataContabile, importo, testo, tipoBanca, categoriaBanca,
      controparte: a.controparte, causaleBanca: a.causale, chiave, rif: impronta(`${base}|${k}`),
    });
  }
  // Saldo finale e data indicati in testa al file (es. "Saldo Finale: 1.234,56", "Periodo Dal: … Al: 31/01/2026").
  let saldoFinale: number | undefined, dataSaldo: string | undefined;
  for (const riga of t.slice(0, rIntest)) {
    const s = riga.filter((c) => c !== null).join(' ');
    const ms = s.match(/saldo\s+(?:finale|contabile|al)[^:\d-]*:?\s*(-?[\d.,]+)/i);
    if (ms && saldoFinale === undefined) saldoFinale = leggiImporto(ms[1]) ?? undefined;
    const md = s.match(/\bal:?\s*(\d{1,2}[/.]\d{1,2}[/.]\d{2,4})/i);
    if (md) dataSaldo = leggiData(md[1]) ?? undefined;
  }
  if (saldoFinale !== undefined && !dataSaldo) dataSaldo = righe.reduce((m, r) => (r.dataContabile > m ? r.dataContabile : m), '');
  return { mappatura: mp, righe, saldoFinale, dataSaldo, identificativo: identificativoFile(t, rIntest, mp) };
}

// ---------- Proposta di classificazione ----------
// Categorie della banca → categoria dell'app (per id o per nome), finché non ne impari altre.
const CATEGORIE_BANCA_BASE: Record<string, string[]> = {
  'alimentari': ['s-alimentari', 'Alimentari', 'Spesa'],
  'stipendio': ['e-paga-lavoro', 'Paga lavoro', 'Stipendio'],
  'interessi': ['e-proventi-finanziari', 'Proventi finanziari'],
  'dividendi': ['e-proventi-finanziari', 'Proventi finanziari'],
  'abbigliamento e accessori': ['s-vestiti', 'Vestiti', 'Abbigliamento'],
  'salute e bellezza': ['s-spese-mediche', 'Spese mediche', 'Sp. Mediche', 'Salute'],
  'regali e donazioni': ['s-regali', 'Regali'],
  'carburanti': ['s-carburante', 'Carburante'],
  'supermercato': ['s-alimentari', 'Alimentari', 'Spesa'],
  'calzature': ['s-vestiti', 'Vestiti', 'Abbigliamento'],
  'abbigliamento': ['s-vestiti', 'Vestiti', 'Abbigliamento'],
};

export function categoriaDaBanca(nome: string | undefined, segno: number, categorie: Categoria[], imparate: Record<string, string>): string | undefined {
  if (!nome) return undefined;
  const k = nome.trim().toLowerCase();
  const tipo = segno >= 0 ? 'entrata' : 'spesa';
  const ok = (id?: string) => { const c = categorie.find((x) => x.id === id && x.attiva !== false); return c && c.tipo === tipo ? c.id : undefined; };
  if (imparate[k]) return ok(imparate[k]);
  for (const v of CATEGORIE_BANCA_BASE[k] ?? []) {
    const c = categorie.find((x) => x.attiva !== false && x.tipo === tipo && (x.id === v || x.nome.toLowerCase() === v.toLowerCase()));
    if (c) return c.id;
  }
  return undefined;
}

export function descrizioneDi(r: RigaBanca): string {
  if (!r.causaleBanca) return r.controparte;
  // Causale senza codici (numeri lunghi, identificativi): restano nel testo originale della banca.
  const parole = r.causaleBanca.split(/\s+/).filter((w) => !(w.length <= 2 && /\d/.test(w)) && (w.match(/\d/g)?.length ?? 0) < 7 && !(/\d/.test(w) && /[a-z]/i.test(w) && w.length >= 6));
  let cau = '';
  for (const w of parole) { if ((cau + ' ' + w).trim().length > 50) break; cau = (cau + ' ' + w).trim(); }
  cau = cau.replace(/[\s\-–,.:/]+$/, '');
  return cau ? `${r.controparte} – ${maiuscolaIniziale(cau)}` : r.controparte;
}
const maiuscolaIniziale = (s: string) => { const x = s.toLowerCase(); return x.charAt(0).toUpperCase() + x.slice(1); };

export function proponi(r: RigaBanca, contoId: string, conti: Conto[], categorie: Categoria[], imp: ImpostazioniImport): Classificazione {
  const descrizione = descrizioneDi(r);
  const daRegola = (g: Regola): Classificazione => ({
    azione: g.azione, categoriaId: g.categoriaId, contoAltroId: g.contoAltroId, causale: g.causale,
    descrizione: g.descrizione || descrizione, origine: 'regola',
  });
  const esatta = imp.regole.find((g) => g.chiave === r.chiave);
  if (esatta) return daRegola(esatta);
  const ctrl = norm(r.controparte);
  const simile = ctrl ? [...imp.regole].sort((a, b) => b.usataIl.localeCompare(a.usataIl)).find((g) => g.controparte === ctrl) : undefined;
  if (simile && (simile.azione !== 'giroconto' || !r.causaleBanca)) return daRegola(simile);

  // Prelievo di contanti → giroconto verso il conto Contanti.
  if (r.importo < 0 && /prelievo/i.test(`${r.tipoBanca ?? ''} ${r.categoriaBanca ?? ''}`)) {
    const contanti = conti.find((c) => c.tipo === 'contanti' && c.attivo);
    if (contanti) return { azione: 'giroconto', contoAltroId: contanti.id, causale: 'prelievo', descrizione: 'Prelievo contanti', origine: 'automatica' };
  }
  // Sul conto della carta: il pagamento dell'estratto conto arriva dal conto di addebito.
  const questo = conti.find((c) => c.id === contoId);
  if (r.importo > 0 && questo?.tipo === 'carta' && questo.contoAddebitoId && /addebito|pagamento|payment|ricevut/i.test(r.testo)) {
    return { azione: 'giroconto', contoAltroId: questo.contoAddebitoId, causale: 'addebito_carta', descrizione: `Addebito ${questo.nome}`, origine: 'automatica' };
  }
  // Addebito dell'estratto conto di una carta collegata a questo conto: se c'è una sola carta di quel circuito.
  if (r.importo < 0) {
    const carte = conti.filter((c) => c.tipo === 'carta' && c.attivo && c.contoAddebitoId === contoId);
    const t = norm(`${r.controparte} ${r.testo}`);
    const candidate = carte.filter((c) => norm(`${c.nome} ${c.istituto ?? ''}`).split(' ').some((w) => w.length >= 4 && t.includes(w)));
    if (candidate.length === 1) return { azione: 'giroconto', contoAltroId: candidate[0].id, causale: 'addebito_carta', descrizione: `Addebito ${candidate[0].nome}`, origine: 'automatica' };
  }
  // Ritenute fiscali su interessi e dividendi: riducono i proventi (rettifica dell'entrata).
  if (r.importo < 0 && /^rit(enuta|\.|en\.)/i.test(`${r.tipoBanca ?? ''} ${r.testo}`.trim())) {
    const prov = categorie.find((c) => c.tipo === 'entrata' && c.attiva !== false && (c.id === 'e-proventi-finanziari' || /proventi finanziari/i.test(c.nome)));
    if (prov) return { azione: 'entrata', categoriaId: prov.id, descrizione, origine: 'automatica' };
  }
  const cat = categoriaDaBanca(r.categoriaBanca, r.importo, categorie, imp.categorieBanca);
  if (cat) return { azione: r.importo >= 0 ? 'entrata' : 'spesa', categoriaId: cat, descrizione, origine: 'banca' };
  return { azione: r.importo >= 0 ? 'entrata' : 'spesa', descrizione, origine: 'nessuna' };
}

export const classificata = (c: Classificazione) =>
  c.azione === 'salta' || (c.azione === 'giroconto' ? !!c.contoAltroId : !!c.categoriaId);

// ---------- Doppioni ----------
export interface Abbinamento { stato: 'nuova' | 'importata' | 'presente' | 'esclusa'; movimentoId?: string }

/** Per ogni riga: già importata (stessa impronta), già presente (stesso conto, importo e data vicina) o nuova. */
export function abbina(righe: RigaBanca[], conto: Conto, movimenti: Movimento[]): Abbinamento[] {
  const attivi = movimenti.filter((m) => !m.eliminato);
  const perRif = new Map(attivi.filter((m) => m.rifBanca).map((m) => [m.rifBanca!, m.id]));
  const usati = new Set<string>(perRif.values());
  const giorni = (a: string, b: string) => Math.abs((Date.parse(a) - Date.parse(b)) / 86400000);
  const out: Abbinamento[] = righe.map((r) => {
    if (perRif.has(r.rif)) return { stato: 'importata', movimentoId: perRif.get(r.rif) };
    // Le spese fatte prima del saldo iniziale sono già comprese nel saldo (si registrano quando si fanno),
    // anche se la banca le ha contabilizzate dopo.
    if (r.data < conto.dataSaldoIniziale) return { stato: 'esclusa' };
    return { stato: 'nuova' };
  });
  // Abbinamento con i movimenti inseriti a mano: prima le date più vicine.
  const candidati: { i: number; id: string; d: number }[] = [];
  righe.forEach((r, i) => {
    if (out[i].stato !== 'nuova') return;
    for (const m of attivi) {
      if (usati.has(m.id) || m.rifBanca) continue;
      const verso = movimentoVerso(m, conto.id);
      if (verso === 0 || Math.sign(verso) !== Math.sign(r.importo)) continue;
      if (Math.abs(Math.abs(m.importo) - Math.abs(r.importo)) > 0.005) continue;
      const d = Math.min(giorni(m.data, r.data), giorni(m.data, r.dataContabile));
      if (d <= 5) candidati.push({ i, id: m.id, d });
    }
  });
  candidati.sort((a, b) => a.d - b.d);
  for (const c of candidati) {
    if (out[c.i].stato !== 'nuova' || usati.has(c.id)) continue;
    out[c.i] = { stato: 'presente', movimentoId: c.id };
    usati.add(c.id);
  }
  return out;
}

/** +1 se il movimento fa entrare soldi nel conto, −1 se li fa uscire, 0 se non lo tocca. */
function movimentoVerso(m: Movimento, contoId: string): number {
  const segno = m.importo < 0 ? -1 : 1; // rettifiche
  if (m.tipo === 'entrata' && m.contoId === contoId) return segno;
  if (m.tipo === 'spesa' && m.contoId === contoId) return -segno;
  if (m.tipo === 'giroconto') { if (m.contoId === contoId) return -1; if (m.contoDestId === contoId) return 1; }
  return 0;
}

// ---------- Da riga a movimento ----------
export function aMovimento(r: RigaBanca, c: Classificazione, conto: Conto): Omit<Movimento, 'creatoIl' | 'modificatoIl'> {
  const base = { id: `banca-${r.rif}`, data: r.data, descrizione: c.descrizione, rifBanca: r.rif, testoBanca: r.testo };
  if (c.azione === 'giroconto') {
    const esce = r.importo < 0;
    return { ...base, tipo: 'giroconto', importo: Math.abs(r.importo), contoId: esce ? conto.id : c.contoAltroId!, contoDestId: esce ? c.contoAltroId : conto.id, causale: c.causale ?? 'altro' };
  }
  // Spesa con soldi in entrata (rimborso) o entrata con soldi in uscita (ritenuta): importo negativo = rettifica.
  const importo = c.azione === 'spesa' ? -r.importo : r.importo;
  return { ...base, tipo: c.azione as TipoMovimento, importo, contoId: conto.id, categoriaId: c.categoriaId };
}

/** Regola da ricordare dopo una scelta. */
export function nuovaRegola(r: RigaBanca, c: Classificazione): Regola {
  return {
    chiave: r.chiave, controparte: norm(r.controparte), azione: c.azione, categoriaId: c.categoriaId,
    contoAltroId: c.contoAltroId, causale: c.causale, descrizione: c.descrizione !== descrizioneDi(r) ? c.descrizione : undefined,
    usataIl: new Date().toISOString(),
  };
}

export function aggiornaRegole(regole: Regola[], nuove: Regola[]): Regola[] {
  const m = new Map(regole.map((g) => [g.chiave, g]));
  nuove.forEach((g) => m.set(g.chiave, g));
  // Tengo le 250 più recenti: le impostazioni stanno in una cella del foglio Google (max 50.000 caratteri).
  return [...m.values()].sort((a, b) => b.usataIl.localeCompare(a.usataIl)).slice(0, 250);
}

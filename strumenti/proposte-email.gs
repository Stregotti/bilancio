/**
 * Bilancio — spese proposte dalle email (bollette, avvisi di addebito).
 *
 * Gira nel tuo account Google (Apps Script), non su server di terzi. Ogni ora cerca in Gmail le email dei
 * fornitori elencati in REGOLE, legge importo e scadenza (dal testo, oppure dal PDF allegato) e le scrive come
 * proposte nella scheda "Proposte" del foglio "Bilancio — Personale". L'app le mostra in Home → Da fare:
 * le confermi (diventano movimenti) o le scarti. Facoltativo: una notifica sul telefono con ntfy.
 *
 * Installazione (una volta sola):
 *  1. Apri il foglio "Bilancio — Personale" → Estensioni → Apps Script, incolla questo file al posto del codice.
 *  2. A sinistra, Servizi (+) → "Drive API" → Aggiungi (serve per leggere gli importi dai PDF).
 *  3. Completa CONFIG e REGOLE qui sotto, salva, scegli la funzione "prova" ed eseguila: nel registro vedi cosa
 *     verrebbe proposto dalle email degli ultimi 60 giorni (non scrive nulla). Google chiede le autorizzazioni.
 *  4. Scegli la funzione "installa" ed eseguila: da quel momento il controllo parte da solo ogni ora.
 */

const CONFIG = {
  // Notifiche con l'app ntfy (gratuita): scegli un nome lungo e difficile da indovinare e iscriviti allo stesso
  // nome nell'app ntfy. Vuoto = nessuna notifica.
  NTFY_TOPIC: '',
  // true: la notifica mostra fornitore e importo (passano dal server di ntfy). false: solo "N spese da confermare".
  NOTIFICA_DETTAGLI: false,
  APP_URL: 'https://stregotti.github.io/bilancio/#/proposte',
  GIORNI: 14,                 // quanto indietro cercare a ogni controllo
  // Ultime 4 cifre della carta → nome del conto nell'app (per le email di PayPal o della carta). Es. { '1234': 'Carta oro' }
  CARTE: {},
  // Stesso importo entro questi giorni da due email diverse (es. Amazon pagato con PayPal) = una sola proposta.
  GIORNI_DOPPIONE: 3,
  ETICHETTA: 'Bilancio-letta', // etichetta Gmail messa alle email già lette (così non vengono riproposte)
};

// Una regola per fornitore. cerca: filtro di ricerca Gmail. contabilita: 'personale' o 'famiglia'.
// acquisti: 'amazon' | 'paypal' | 'carta' per gli acquisti (ricava il negozio e la carta usata).
// priorita: tra due email dello stesso acquisto resta quella con priorità più alta (più descrittiva).
// categoria e conto: nomi (anche parziali) come nell'app; li cambi comunque quando confermi, e l'app ricorda
// la scelta per le volte successive. giorniAddebito: se l'email non ha una scadenza (es. "entro 2 giorni").
const REGOLE = [
  // { nome: 'Fornitore luce', cerca: 'from:(bollette@fornitore-luce.it)', contabilita: 'personale', categoria: 'Elettricità', conto: 'Conto principale' },
  // { nome: 'PayPal', cerca: 'from:paypal.it subject:(autorizzato OR ricevuta)', acquisti: 'paypal', priorita: 2 },
  // { nome: 'Condominio', cerca: 'from:(addebiti@amministratore.it) subject:addebito', contabilita: 'famiglia', categoria: 'Spese condominiali', giorniAddebito: 2 },
];

const COLONNE = ['id', 'ricevutaIl', 'mittente', 'oggetto', 'importo', 'scadenza', 'contabilita', 'categoriaSuggerita', 'contoSuggerito', 'stato', 'movimentoId', 'link'];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

// ---------- Lettura di importo e scadenza (funzioni pure) ----------
const NUM = '(\\d{1,3}(?:[.\\s]\\d{3})+,\\d{2}|\\d+,\\d{2}|\\d+\\.\\d{2}(?!\\d))';

/** "1.242,18" → 1242.18 · "609.80" → 609.8 · "91,37" → 91.37 */
function numero(t) {
  const s = String(t).replace(/\s/g, '');
  if (s.includes(',')) return Number(s.replace(/\./g, '').replace(',', '.'));
  return Number(s);
}

function trovaImporto(testo) {
  const t = String(testo).replace(/\*/g, ' ').replace(/\|/g, ' ').replace(/[ \t]+/g, ' ');
  const modelli = [
    'totale\\s+da\\s+pagare', 'importo\\s+da\\s+pagare', 'importo\\s+totale', 'totale\\s+documento', 'totale\\s+fattura',
    'totale\\s+bolletta', 'totale\\s*\\(iva\\s+inclusa\\)', 'importo\\s+totale\\s+del\\s+pagamento', 'pagamento\\s+di', 'importo', 'totale',
  ];
  for (const m of modelli) {
    const r = new RegExp(m + '[^\\d]{0,40}?(?:€|eur(?:o)?)?\\s*' + NUM, 'i').exec(t);
    if (r) { const v = numero(r[1]); if (v > 0 && v < 100000) return v; }
  }
  const euro = new RegExp('(?:€|eur)\\s*' + NUM + '|' + NUM + '\\s*(?:€|eur)', 'i').exec(t);
  if (euro) { const v = numero(euro[1] || euro[2]); if (v > 0 && v < 100000) return v; }
  return null;
}

function iso(a, m, g) { return a + '-' + String(m).padStart(2, '0') + '-' + String(g).padStart(2, '0'); }

/** Scadenza o data di addebito: "Scadenza: 26/11/2026", "Scadenza pagamento 04 dicembre 2026", "entro 2 giorni". */
function trovaScadenza(testo, ricevuta, giorniAddebito) {
  const t = String(testo).replace(/\*/g, ' ').replace(/\|/g, ' ');
  let r = /(?:scadenza|scade|in scadenza il|data (?:di )?addebito)[^\d\n]{0,25}(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/i.exec(t);
  if (r) { const a = r[3].length === 2 ? 2000 + Number(r[3]) : Number(r[3]); return iso(a, r[2], r[1]); }
  r = new RegExp('(?:scadenza|scade|addebito)[^\\d\\n]{0,25}(\\d{1,2})\\s+(' + MESI.join('|') + ')\\s+(\\d{4})', 'i').exec(t);
  if (r) return iso(r[3], MESI.indexOf(r[2].toLowerCase()) + 1, r[1]);
  const d = new Date(ricevuta);
  r = /entro\s+(\d{1,2})\s+giorni/i.exec(t);
  const giorni = r ? Number(r[1]) : giorniAddebito;
  if (giorni) { d.setDate(d.getDate() + giorni); return iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); }
  return null;
}

/** Acquisti: negozio e ultime cifre della carta, dove l'email li riporta. */
function trovaAcquisto(testo, oggetto, tipo) {
  const t = String(testo).replace(/\*/g, ' ');
  const pulito = (x) => (x || '').replace(/\s+/g, ' ').replace(/^[\s|:]+|[\s|.]+$/g, '').slice(0, 60);
  let negozio = '';
  if (tipo === 'paypal') {
    let r = /(?:Pagamento a|Commerciante)\s*\|?\s*\|?\s*([^|\n]+)/i.exec(t);
    if (r) negozio = pulito(r[1]);
    if (!negozio && (r = /a favore di (.+)$/i.exec(oggetto || ''))) negozio = pulito(r[1]);
    if (!negozio && (r = /^(.+?):\s*[\d.,]+\s*€/.exec(oggetto || ''))) negozio = pulito(r[1]);
  } else if (tipo === 'amazon') {
    const r = /[“"](.+?)[”"]/.exec(oggetto || '');
    negozio = 'Amazon' + (r ? ' · ' + pulito(r[1]).replace(/\.\.\.$/, '') : '');
  } else if (tipo === 'carta') {
    const r = /(?:presso|esercente|commerciante|negozio)\s*:?\s*\|?\s*([^|\n,]+)/i.exec(t);
    if (r) negozio = pulito(r[1]);
  }
  const c = /(?:amex|american express|visa|mastercard|carta)[^\d\n]{0,30}?(\d{4})\b/i.exec(t);
  return { negozio: negozio, carta: c ? c[1] : '', tipoCarta: /amex|american express/i.test(c ? c[0] : '') ? 'AMEX' : '' };
}

// ---------- Gmail, foglio e notifiche ----------
function testoPdf(allegato) {
  if (typeof Drive === 'undefined') return '';
  const nome = allegato.getName() || '';
  if (!/pdf$/i.test(nome) && allegato.getContentType() !== 'application/pdf') return '';
  let f = null;
  try {
    f = Drive.Files.create({ name: 'bilancio-temporaneo', mimeType: 'application/vnd.google-apps.document' }, allegato.copyBlob().setContentType('application/pdf'), { ocrLanguage: 'it' });
    return DocumentApp.openById(f.id).getBody().getText();
  } catch (e) {
    console.warn('PDF non letto: ' + e);
    return '';
  } finally {
    if (f) try { Drive.Files.remove(f.id); } catch (e) { /* già rimosso */ }
  }
}

function leggiMessaggio(msg, regola) {
  const ricevuta = msg.getDate();
  const testo = msg.getPlainBody() || msg.getBody().replace(/<[^>]+>/g, ' ');
  let importo = trovaImporto(testo);
  let scadenza = trovaScadenza(testo, ricevuta, regola.giorniAddebito);
  if (importo === null || scadenza === null) {
    for (const a of msg.getAttachments()) {
      const pdf = testoPdf(a);
      if (!pdf) continue;
      if (importo === null) importo = trovaImporto(pdf);
      if (scadenza === null) scadenza = trovaScadenza(pdf, ricevuta, regola.giorniAddebito);
      break;
    }
  }
  let mittente = regola.nome, conto = regola.conto || '';
  if (regola.acquisti) {
    const a = trovaAcquisto(testo, msg.getSubject(), regola.acquisti);
    if (a.negozio) mittente = regola.acquisti === 'amazon' ? a.negozio : regola.nome + ' · ' + a.negozio;
    if (!conto && a.carta) conto = CONFIG.CARTE[a.carta] || a.tipoCarta || '';
  }
  return {
    id: msg.getId(), ricevutaIl: ricevuta.toISOString(), mittente: mittente, oggetto: msg.getSubject(),
    importo: importo, scadenza: scadenza, contabilita: regola.contabilita || 'personale', categoriaSuggerita: regola.categoria || '',
    contoSuggerito: conto, stato: 'nuova', movimentoId: '', link: 'https://mail.google.com/mail/u/0/#all/' + msg.getId(),
    priorita: regola.priorita || 0,
  };
}

function cerca(giorni, soloNuove) {
  const out = [];
  for (const r of REGOLE) {
    const q = '(' + r.cerca + ') newer_than:' + giorni + 'd' + (soloNuove ? ' -label:' + CONFIG.ETICHETTA : '');
    for (const th of GmailApp.search(q, 0, 50)) {
      const msg = th.getMessages()[th.getMessageCount() - 1];
      const p = leggiMessaggio(msg, r);
      if (r.acquisti && p.importo === null) continue; // email del negozio senza un importo (avvisi, promozioni)
      out.push({ thread: th, proposta: p });
    }
  }
  return out;
}

function schedaProposte() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName('Proposte');
  if (!sh) sh = ss.insertSheet('Proposte');
  if (sh.getLastRow() === 0) sh.appendRow(COLONNE);
  return sh;
}

function notifica(nuove) {
  if (!CONFIG.NTFY_TOPIC || nuove.length === 0) return;
  const testo = CONFIG.NOTIFICA_DETTAGLI
    ? nuove.map((p) => p.mittente + (p.importo ? ' ' + p.importo.toFixed(2).replace('.', ',') + ' €' : '') + (p.scadenza ? ' (scad. ' + p.scadenza.split('-').reverse().slice(0, 2).join('/') + ')' : '')).join('\n')
    : (nuove.length === 1 ? 'Una spesa' : nuove.length + ' spese') + ' dalle email da confermare';
  UrlFetchApp.fetch('https://ntfy.sh/' + encodeURIComponent(CONFIG.NTFY_TOPIC), {
    method: 'post', payload: testo, muteHttpExceptions: true,
    headers: { Title: 'Bilancio: spese da confermare', Click: CONFIG.APP_URL, Tags: 'receipt' },
  });
}

/** Manda una notifica di prova al telefono (per controllare che l'app ntfy sia iscritta all'argomento giusto). */
function provaNotifica() {
  if (!CONFIG.NTFY_TOPIC) { console.log('Imposta prima NTFY_TOPIC in CONFIG'); return; }
  notifica([{ mittente: 'Prova', importo: 1, scadenza: '' }]);
  console.log('Notifica di prova inviata: controlla il telefono.');
}

/** Controllo periodico: scrive le nuove proposte e segna le email come lette dall'app. */
function controllaEmail() {
  const sh = schedaProposte();
  const righe = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, COLONNE.length).getValues() : [];
  const ids = new Set(righe.map((r) => String(r[0])));
  const col = (n) => COLONNE.indexOf(n);
  const etichetta = GmailApp.getUserLabelByName(CONFIG.ETICHETTA) || GmailApp.createLabel(CONFIG.ETICHETTA);
  const nuove = [];
  const trovate = cerca(CONFIG.GIORNI, true).sort((a, b) => (b.proposta.priorita || 0) - (a.proposta.priorita || 0));
  for (const { thread, proposta } of trovate) {
    if (!ids.has(proposta.id)) {
      const gemella = doppione(righe, proposta);
      if (gemella >= 0) {
        // Stesso acquisto da un'altra email: tengo una sola proposta, con il negozio più descrittivo e la carta se manca.
        const r = righe[gemella];
        if (String(r[col('stato')]) === 'nuova') {
          if (!String(r[col('contoSuggerito')]) && proposta.contoSuggerito) sh.getRange(gemella + 2, col('contoSuggerito') + 1).setValue(proposta.contoSuggerito);
          if (String(r[col('mittente')]).indexOf('·') < 0 && proposta.mittente.indexOf('·') >= 0) sh.getRange(gemella + 2, col('mittente') + 1).setValue(proposta.mittente);
        }
      } else {
        const riga = COLONNE.map((c) => (proposta[c] === null || proposta[c] === undefined ? '' : proposta[c]));
        sh.appendRow(riga);
        righe.push(riga);
        nuove.push(proposta);
      }
      ids.add(proposta.id);
    }
    thread.addLabel(etichetta);
  }
  notifica(nuove);
}

/** Indice di una proposta con lo stesso importo entro CONFIG.GIORNI_DOPPIONE giorni (−1 se non c'è). */
function doppione(righe, p) {
  if (!p.importo) return -1;
  const iImp = COLONNE.indexOf('importo'), iData = COLONNE.indexOf('ricevutaIl');
  const t = new Date(p.ricevutaIl).getTime();
  for (let i = righe.length - 1; i >= 0; i--) {
    const v = Number(righe[i][iImp]);
    const d = new Date(righe[i][iData]).getTime();
    if (Math.abs(v - p.importo) < 0.005 && Math.abs(d - t) <= CONFIG.GIORNI_DOPPIONE * 86400000) return i;
  }
  return -1;
}

/** Prova senza scrivere nulla: mostra nel registro cosa verrebbe proposto dalle email degli ultimi 60 giorni. */
function prova() {
  if (!REGOLE.length) { console.log('Aggiungi almeno una regola in REGOLE'); return; }
  console.log('Cerco le email degli ultimi 60 giorni per ' + REGOLE.length + ' fornitori…');
  const trovate = cerca(60, false);
  for (const { proposta: p } of trovate) {
    console.log(p.ricevutaIl.slice(0, 10) + ' · ' + p.mittente + ' · importo ' + (p.importo === null ? 'NON TROVATO' : p.importo) + ' · scadenza ' + (p.scadenza || '—') + (p.contoSuggerito ? ' · conto ' + p.contoSuggerito : '') + ' · ' + p.oggetto);
  }
  console.log(trovate.length ? 'Fine: ' + trovate.length + ' email trovate (nessuna scritta nel foglio).' : 'Nessuna email trovata: controlla i filtri in REGOLE.');
}

/** Attiva il controllo ogni ora (una sola volta). */
function installa() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'controllaEmail').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('controllaEmail').timeBased().everyHours(1).create();
  controllaEmail();
  console.log('Fatto: il controllo delle email parte ogni ora.');
}

// Per le prove fuori da Google (non usato da Apps Script).
if (typeof module !== 'undefined') module.exports = { trovaImporto, trovaScadenza, numero, trovaAcquisto };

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
  ETICHETTA: 'Bilancio-letta', // etichetta Gmail messa alle email già lette (così non vengono riproposte)
};

// Una regola per fornitore. cerca: filtro di ricerca Gmail. contabilita: 'personale' o 'famiglia'.
// categoria e conto: nomi (anche parziali) come nell'app; li cambi comunque quando confermi, e l'app ricorda
// la scelta per le volte successive. giorniAddebito: se l'email non ha una scadenza (es. "entro 2 giorni").
const REGOLE = [
  // { nome: 'Fornitore luce', cerca: 'from:(bollette@fornitore-luce.it)', contabilita: 'personale', categoria: 'Elettricità', conto: 'Conto principale' },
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
    'totale\\s+bolletta', 'totale\\s*\\(iva\\s+inclusa\\)', 'importo', 'totale',
  ];
  for (const m of modelli) {
    const r = new RegExp(m + '[^\\d\\n]{0,40}?(?:€|eur(?:o)?)?\\s*' + NUM, 'i').exec(t);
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
  return {
    id: msg.getId(), ricevutaIl: ricevuta.toISOString(), mittente: regola.nome, oggetto: msg.getSubject(),
    importo: importo, scadenza: scadenza, contabilita: regola.contabilita || 'personale', categoriaSuggerita: regola.categoria || '',
    contoSuggerito: regola.conto || '', stato: 'nuova', movimentoId: '', link: 'https://mail.google.com/mail/u/0/#all/' + msg.getId(),
  };
}

function cerca(giorni, soloNuove) {
  const out = [];
  for (const r of REGOLE) {
    const q = '(' + r.cerca + ') newer_than:' + giorni + 'd' + (soloNuove ? ' -label:' + CONFIG.ETICHETTA : '');
    for (const th of GmailApp.search(q, 0, 50)) {
      const msg = th.getMessages()[th.getMessageCount() - 1];
      out.push({ thread: th, proposta: leggiMessaggio(msg, r) });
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

/** Controllo periodico: scrive le nuove proposte e segna le email come lette dall'app. */
function controllaEmail() {
  const sh = schedaProposte();
  const ids = new Set(sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map((r) => String(r[0])) : []);
  const etichetta = GmailApp.getUserLabelByName(CONFIG.ETICHETTA) || GmailApp.createLabel(CONFIG.ETICHETTA);
  const nuove = [];
  for (const { thread, proposta } of cerca(CONFIG.GIORNI, true)) {
    if (!ids.has(proposta.id)) {
      sh.appendRow(COLONNE.map((c) => (proposta[c] === null || proposta[c] === undefined ? '' : proposta[c])));
      ids.add(proposta.id);
      nuove.push(proposta);
    }
    thread.addLabel(etichetta);
  }
  notifica(nuove);
}

/** Prova senza scrivere nulla: mostra nel registro cosa verrebbe proposto dalle email degli ultimi 60 giorni. */
function prova() {
  if (!REGOLE.length) { console.log('Aggiungi almeno una regola in REGOLE'); return; }
  console.log('Cerco le email degli ultimi 60 giorni per ' + REGOLE.length + ' fornitori…');
  const trovate = cerca(60, false);
  for (const { proposta: p } of trovate) {
    console.log(p.ricevutaIl.slice(0, 10) + ' · ' + p.mittente + ' · importo ' + (p.importo === null ? 'NON TROVATO' : p.importo) + ' · scadenza ' + (p.scadenza || '—') + ' · ' + p.oggetto);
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
if (typeof module !== 'undefined') module.exports = { trovaImporto, trovaScadenza, numero };

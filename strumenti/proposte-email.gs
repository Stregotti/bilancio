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
  try { controllaAvvisi(); } catch (e) { console.log('Avvisi non riusciti: ' + e); }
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
// ---------- Avvisi dalla contabilità (anche ad app chiusa) ----------
// Ogni ora, insieme alle email, legge i fogli dell'app e manda una notifica (una sola volta per ciascun avviso) per:
// spese ricorrenti da confermare arrivate a scadenza, addebiti delle carte da registrare, bonifici dalla Famiglia
// (o di conguaglio) da registrare sul tuo conto, possibili doppioni nelle spese di Famiglia.
// Saldo sotto soglia e budget superato li manda l'app, subito dopo il movimento che li causa.
const AVVISI = {
  ATTIVI: true,
  // Foglio "Bilancio — Famiglia": vuoto = lo cerca per nome nel tuo Drive. Puoi incollare qui l'indirizzo del foglio.
  FOGLIO_FAMIGLIA: '',
  APP: 'https://stregotti.github.io/bilancio/#/',
};

function avvTesto(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return v === null || v === undefined ? '' : String(v);
}
function avvLeggi(ss, nome) {
  const sh = ss && ss.getSheetByName(nome);
  if (!sh || sh.getLastRow() < 2) return [];
  const v = sh.getDataRange().getValues();
  const h = v[0].map((x) => String(x).trim());
  return v.slice(1).map((r) => { const o = {}; h.forEach((k, i) => { if (k) o[k] = r[i]; }); return o; });
}
const avvVero = (v) => v === true || v === 'TRUE' || v === 'true' || v === 'VERO' || v === 1;
const avvNum = (v) => (typeof v === 'number' ? v : Number(String(v || '').replace(',', '.')) || 0);
const avvEuro = (n) => n.toFixed(2).replace('.', ',') + ' €';
const avvGiorno = (iso) => iso.split('-').reverse().slice(0, 2).join('/');
function avvIso(d) { return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function avvDa(iso) { const p = iso.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
function avvPiuGiorni(iso, n) { const d = avvDa(iso); d.setDate(d.getDate() + n); return avvIso(d); }
function avvDataDelMese(a, m0, g) { const t = new Date(a, m0, 1); const ult = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate(); return avvIso(new Date(t.getFullYear(), t.getMonth(), Math.min(g, ult))); }
function avvImpostazione(righe, chiave) {
  const r = righe.find((x) => String(x.chiave) === chiave);
  if (!r) return undefined;
  try { return JSON.parse(String(r.valore)); } catch (e) { return r.valore; }
}

function avvFoglioFamiglia() {
  try {
    if (AVVISI.FOGLIO_FAMIGLIA) return SpreadsheetApp.openByUrl(AVVISI.FOGLIO_FAMIGLIA);
    const it = DriveApp.getFilesByName('Bilancio — Famiglia');
    let migliore = null;
    while (it.hasNext()) { const f = it.next(); if (!migliore || f.getLastUpdated() > migliore.getLastUpdated()) migliore = f; }
    return migliore ? SpreadsheetApp.openById(migliore.getId()) : null;
  } catch (e) { console.log('Foglio Famiglia non raggiungibile: ' + e); return null; }
}

/** Gli avvisi di oggi: [{ chiave, gruppo, testo, link }]. */
function trovaAvvisi(oggiIso) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const mov = avvLeggi(ss, 'Movimenti').filter((m) => !avvVero(m.eliminato));
  const ids = new Set(avvLeggi(ss, 'Movimenti').map((m) => String(m.id)));
  const conti = avvLeggi(ss, 'Conti');
  const out = [];
  // 1. Spese ricorrenti da confermare (non automatiche), scadute negli ultimi 45 giorni.
  const PASSO = { mensile: 1, bimestrale: 2, trimestrale: 3, semestrale: 6, annuale: 12 };
  for (const r of avvLeggi(ss, 'Ricorrenti')) {
    if (!avvVero(r.attiva) || avvVero(r.automatica) || !PASSO[r.frequenza]) continue;
    const inizio = avvTesto(r.inizio).slice(0, 10), fine = avvTesto(r.fine).slice(0, 10);
    if (!inizio) continue;
    const saltate = new Set(String(r.saltate || '').split(',').filter(Boolean));
    const d0 = avvDa(inizio);
    for (let k = 0; k < 600; k++) {
      const d = avvDataDelMese(d0.getFullYear(), d0.getMonth() + k * PASSO[r.frequenza], d0.getDate());
      if (d > oggiIso || (fine && d > fine)) break;
      if (d < avvPiuGiorni(oggiIso, -45) || saltate.has(d) || ids.has('ric-' + r.id + '-' + d)) continue;
      out.push({ chiave: 'ric-' + r.id + '-' + d, gruppo: 'Spese ricorrenti da confermare', testo: r.descrizione + ' ' + avvEuro(avvNum(r.importo)) + ' (' + avvGiorno(d) + ')', link: 'home' });
    }
  }
  // 2. Addebiti delle carte scaduti e non registrati.
  const [a, m] = oggiIso.split('-').map(Number);
  for (const c of conti) {
    if (!avvVero(c.attivo) || c.tipo !== 'carta' || !c.contoAddebitoId || !avvNum(c.giornoAddebito) || !avvNum(c.giornoChiusura)) continue;
    for (let k = -1; k <= 0; k++) {
      const data = avvDataDelMese(a, m - 1 + k, avvNum(c.giornoAddebito));
      if (data > oggiIso || data < avvPiuGiorni(oggiIso, -40) || data < avvTesto(c.dataSaldoIniziale).slice(0, 10)) continue;
      const chiusura = avvDataDelMese(a, m - 1 + k - (avvVero(c.addebitoMeseSuccessivo) ? 1 : 0), avvNum(c.giornoChiusura));
      const id = 'addebito-' + c.id + '-' + data;
      const pagato = ids.has(id) || mov.some((x) => x.tipo === 'giroconto' && String(x.contoDestId) === String(c.id) && avvTesto(x.data).slice(0, 10) > chiusura);
      if (!pagato) out.push({ chiave: id, gruppo: 'Addebiti carte da registrare', testo: c.nome + ' (' + avvGiorno(data) + ')', link: 'home' });
    }
  }
  // 3 e 4. Dalla contabilità di Famiglia.
  const io = avvImpostazione(avvLeggi(ss, 'Impostazioni'), 'membroId');
  const fam = io ? avvFoglioFamiglia() : null;
  if (fam) {
    const fMov = avvLeggi(fam, 'Movimenti').filter((x) => !avvVero(x.eliminato));
    const fConti = avvLeggi(fam, 'Conti');
    const mioAnticipi = (fConti.find((c) => String(c.membro) === io) || {}).id;
    const fatti = new Set(mov.map((x) => String(x.conguaglioId || '')).filter(Boolean));
    const contrib = 'fe-contributo-' + io;
    for (const x of fMov) {
      const id = String(x.id);
      if (id.startsWith('pers-') || fatti.has(id)) continue;
      const c = String(x.causale || '');
      const mio = (c === 'conguaglio' && mioAnticipi && (String(x.contoId) === mioAnticipi || String(x.contoDestId) === mioAnticipi))
        || (c === 'rimborso_componente' && mioAnticipi && String(x.contoDestId) === mioAnticipi)
        || ((c === 'restituzione_contributo' || c === 'contributo_componente') && String(x.categoriaId) === contrib);
      if (!mio) continue;
      const nome = { conguaglio: 'Conguaglio', rimborso_componente: 'Rimborso spese anticipate', restituzione_contributo: 'Restituzione contributo', contributo_componente: 'Contributo alla Famiglia' }[c];
      out.push({ chiave: 'bonifico-' + id, gruppo: 'Bonifici da registrare sul tuo conto', testo: nome + ' ' + avvEuro(Math.abs(avvNum(x.importo))) + ' (' + avvGiorno(avvTesto(x.data).slice(0, 10)) + ')', link: 'altro/regola' });
    }
    // Possibili doppioni: stesse spese (importo) a meno di 7 giorni, con almeno una registrata negli ultimi 3 giorni.
    const non = new Set(avvImpostazione(avvLeggi(fam, 'Impostazioni'), 'nonDoppioni') || []);
    const spese = fMov.filter((x) => x.tipo === 'spesa' && avvNum(x.importo) > 0).map((x) => ({ id: String(x.id), data: avvTesto(x.data).slice(0, 10), importo: avvNum(x.importo), creato: avvTesto(x.creatoIl).slice(0, 10), descr: String(x.descrizione || '') }));
    const recente = avvPiuGiorni(oggiIso, -3);
    for (let i = 0; i < spese.length; i++) for (let j = i + 1; j < spese.length; j++) {
      const p = spese[i], q = spese[j];
      if (Math.round(p.importo * 100) !== Math.round(q.importo * 100)) continue;
      if (Math.abs(avvDa(p.data) - avvDa(q.data)) > 7 * 86400000) continue;
      if (p.creato < recente && q.creato < recente) continue;
      const k = [p.id, q.id].sort().join('|');
      if (non.has(k)) continue;
      out.push({ chiave: 'doppione-' + k, gruppo: 'Possibili doppioni in Famiglia', testo: avvEuro(p.importo) + ': ' + (p.descr || 'spesa') + ' / ' + (q.descr || 'spesa'), link: 'doppioni' });
    }
  }
  return out;
}

function controllaAvvisi() {
  if (!AVVISI.ATTIVI || !CONFIG.NTFY_TOPIC) return;
  const props = PropertiesService.getScriptProperties();
  let inviati = {};
  try { inviati = JSON.parse(props.getProperty('avvisiInviati') || '{}'); } catch (e) { inviati = {}; }
  const oggiIso = avvIso(new Date());
  const nuovi = trovaAvvisi(oggiIso).filter((x) => !inviati[x.chiave]);
  const gruppi = {};
  nuovi.forEach((x) => { (gruppi[x.gruppo] = gruppi[x.gruppo] || []).push(x); });
  for (const g of Object.keys(gruppi)) {
    UrlFetchApp.fetch('https://ntfy.sh/' + encodeURIComponent(CONFIG.NTFY_TOPIC), {
      method: 'post', payload: gruppi[g].map((x) => x.testo).join('\n'), muteHttpExceptions: true,
      headers: { Title: 'Bilancio: ' + g, Click: AVVISI.APP + gruppi[g][0].link, Tags: 'bell' },
    });
    gruppi[g].forEach((x) => { inviati[x.chiave] = oggiIso; });
  }
  // Tengo il ricordo degli avvisi per 120 giorni.
  const limite = avvPiuGiorni(oggiIso, -120);
  Object.keys(inviati).forEach((k) => { if (inviati[k] < limite) delete inviati[k]; });
  props.setProperty('avvisiInviati', JSON.stringify(inviati));
}

/** Prova senza inviare nulla: elenca gli avvisi che oggi partirebbero (anche quelli già inviati). */
function provaAvvisi() {
  const tutti = trovaAvvisi(avvIso(new Date()));
  tutti.forEach((x) => console.log(x.gruppo + ' · ' + x.testo));
  console.log(tutti.length ? 'Fine: ' + tutti.length + ' avvisi.' : 'Nessun avviso oggi.');
}

function installa() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'controllaEmail').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('controllaEmail').timeBased().everyHours(1).create();
  controllaEmail();
  console.log('Fatto: il controllo delle email e degli avvisi parte ogni ora.');
}

// Per le prove fuori da Google (non usato da Apps Script).
if (typeof module !== 'undefined') module.exports = { trovaImporto, trovaScadenza, numero, trovaAcquisto };

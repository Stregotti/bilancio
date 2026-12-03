// Lettura di file .xlsx e .csv direttamente nel browser, senza librerie esterne.
// Restituisce una tabella di celle: stringhe, numeri o date (Date in ora locale, a mezzanotte).

export type CellaLetta = string | number | Date | null;
export type Tabella = CellaLetta[][];

export async function leggiTabella(file: File): Promise<Tabella> {
  const nome = file.name.toLowerCase();
  const byte = new Uint8Array(await file.arrayBuffer());
  if (byte[0] === 0x50 && byte[1] === 0x4b) return leggiXlsx(byte);
  if (nome.endsWith('.xls')) throw new Error('Il vecchio formato .xls non è supportato: scarica il file in .xlsx o .csv');
  return leggiCsv(decodificaTesto(byte));
}

// ---------- CSV ----------
function decodificaTesto(b: Uint8Array): string {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(b);
  // Molte banche esportano in Windows-1252: se l'UTF-8 produce caratteri non validi, riprovo così.
  if (utf8.includes('�')) { try { return new TextDecoder('windows-1252').decode(b); } catch { /* non disponibile */ } }
  return utf8.replace(/^﻿/, '');
}

export function leggiCsv(testo: string): Tabella {
  const righe = testo.split(/\r?\n/).slice(0, 20);
  const conta = (sep: string) => righe.reduce((t, r) => t + r.split(sep).length - 1, 0);
  const sep = [';', ',', '\t'].sort((a, b) => conta(b) - conta(a))[0];
  const out: Tabella = [];
  let riga: CellaLetta[] = [], campo = '', virgolette = false;
  for (let i = 0; i < testo.length; i++) {
    const c = testo[i];
    if (virgolette) {
      if (c === '"' && testo[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') virgolette = false; else campo += c;
    } else if (c === '"') virgolette = true;
    else if (c === sep) { riga.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && testo[i + 1] === '\n') i++;
      riga.push(campo); out.push(riga); riga = []; campo = '';
    } else campo += c;
  }
  if (campo || riga.length) { riga.push(campo); out.push(riga); }
  return out.map((r) => r.map((v) => (typeof v === 'string' ? v.trim() : v)));
}

// ---------- XLSX ----------
async function leggiXlsx(byte: Uint8Array): Promise<Tabella> {
  const file = await unzip(byte);
  const testo = (n: string) => (file.has(n) ? new TextDecoder().decode(file.get(n)) : '');
  const xml = (t: string) => new DOMParser().parseFromString(t, 'application/xml');

  // Primo foglio del workbook.
  const wb = xml(testo('xl/workbook.xml'));
  const rels = xml(testo('xl/_rels/workbook.xml.rels'));
  const primo = wb.getElementsByTagName('sheet')[0];
  const rid = primo?.getAttribute('r:id') ?? primo?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  let percorso = 'xl/worksheets/sheet1.xml';
  for (const r of Array.from(rels.getElementsByTagName('Relationship'))) {
    if (r.getAttribute('Id') === rid) { const t = r.getAttribute('Target') ?? ''; percorso = t.startsWith('/') ? t.slice(1) : `xl/${t}`; }
  }

  const condivise = Array.from(xml(testo('xl/sharedStrings.xml')).getElementsByTagName('si')).map((si) =>
    Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''));

  // Stili che sono date (formati 14–22 o personalizzati con g/m/a).
  const stili = xml(testo('xl/styles.xml'));
  const formatiData = new Set<number>([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
  for (const nf of Array.from(stili.getElementsByTagName('numFmt'))) {
    const codice = (nf.getAttribute('formatCode') ?? '').toLowerCase().replace(/"[^"]*"|\[[^\]]*\]/g, '');
    if (/[dy]/.test(codice) || /m{1,4}.*[dy]|[dy].*m/.test(codice)) formatiData.add(Number(nf.getAttribute('numFmtId')));
  }
  const xfs = stili.getElementsByTagName('cellXfs')[0];
  const stileData = xfs ? Array.from(xfs.getElementsByTagName('xf')).map((x) => formatiData.has(Number(x.getAttribute('numFmtId')))) : [];

  const foglio = xml(testo(percorso));
  const out: Tabella = [];
  for (const r of Array.from(foglio.getElementsByTagName('row'))) {
    const nr = Number(r.getAttribute('r')) - 1;
    const riga: CellaLetta[] = [];
    for (const c of Array.from(r.getElementsByTagName('c'))) {
      const rif = c.getAttribute('r') ?? '';
      const col = rif.replace(/\d+/g, '').split('').reduce((t, ch) => t * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const tipo = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? null;
      let valore: CellaLetta = null;
      if (tipo === 's') valore = condivise[Number(v)] ?? '';
      else if (tipo === 'inlineStr') valore = Array.from(c.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('');
      else if (tipo === 'str' || tipo === 'e') valore = v ?? '';
      else if (tipo === 'b') valore = v === '1' ? 'VERO' : 'FALSO';
      else if (v !== null) {
        const n = Number(v);
        valore = stileData[Number(c.getAttribute('s') ?? 0)] ? dataDaSeriale(n) : n;
      }
      riga[col] = valore;
    }
    out[nr] = Array.from(riga, (x) => x ?? null);
  }
  return Array.from(out, (x) => x ?? []);
}

export function dataDaSeriale(n: number): Date {
  const ms = Math.round((n - 25569) * 86400000);
  const d = new Date(ms);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

// Zip: legge la directory centrale e decomprime (deflate) con DecompressionStream.
async function unzip(b: Uint8Array): Promise<Map<string, Uint8Array>> {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let fine = b.length - 22;
  while (fine >= 0 && dv.getUint32(fine, true) !== 0x06054b50) fine--;
  if (fine < 0) throw new Error('File non valido');
  const n = dv.getUint16(fine + 10, true);
  let p = dv.getUint32(fine + 16, true);
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < n; i++) {
    const metodo = dv.getUint16(p + 10, true);
    const compressa = dv.getUint32(p + 20, true);
    const lNome = dv.getUint16(p + 28, true), lExtra = dv.getUint16(p + 30, true), lComm = dv.getUint16(p + 32, true);
    const locale = dv.getUint32(p + 42, true);
    const nome = new TextDecoder().decode(b.subarray(p + 46, p + 46 + lNome));
    p += 46 + lNome + lExtra + lComm;
    if (!/\.(xml|rels)$/.test(nome)) continue;
    const inizio = locale + 30 + dv.getUint16(locale + 26, true) + dv.getUint16(locale + 28, true);
    const dati = b.subarray(inizio, inizio + compressa);
    out.set(nome, metodo === 0 ? dati : await inflate(dati));
  }
  return out;
}

async function inflate(d: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new Error('Questo browser non sa leggere i file .xlsx: usa il formato .csv');
  const s = new Blob([d as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

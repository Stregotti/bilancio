// Lettura di file .xlsx e .csv direttamente nel browser, senza librerie esterne.
// Restituisce una tabella di celle: stringhe, numeri o date (Date in ora locale, a mezzanotte).

export type CellaLetta = string | number | Date | null;
export type Tabella = CellaLetta[][];

export async function leggiTabella(file: File): Promise<Tabella> {
  const nome = file.name.toLowerCase();
  const byte = new Uint8Array(await file.arrayBuffer());
  if (byte[0] === 0x50 && byte[1] === 0x4b) return leggiXlsx(byte);
  if (byte[0] === 0xd0 && byte[1] === 0xcf && byte[2] === 0x11 && byte[3] === 0xe0) return leggiXls(byte);
  if (nome.endsWith('.xls') && /<table|<html/i.test(new TextDecoder().decode(byte.subarray(0, 2000)))) return leggiHtml(decodificaTesto(byte));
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

// ---------- XLS (Excel 97–2003, BIFF8) ----------
// Contenitore "Compound File": trovo lo stream Workbook e leggo il primo foglio (stringhe, numeri).
function leggiXls(b: Uint8Array): Tabella {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const sett = 1 << dv.getUint16(30, true), mini = 1 << dv.getUint16(32, true);
  const settore = (i: number) => b.subarray(512 + i * sett, 512 + (i + 1) * sett);
  // Tabella di allocazione (FAT) dai settori indicati nel DIFAT.
  const difat: number[] = [];
  for (let i = 0; i < 109; i++) { const v = dv.getInt32(76 + i * 4, true); if (v >= 0) difat.push(v); }
  let succ = dv.getInt32(68, true);
  while (succ >= 0) { const sd = new DataView(settore(succ).buffer, settore(succ).byteOffset, sett); for (let i = 0; i < sett / 4 - 1; i++) { const v = sd.getInt32(i * 4, true); if (v >= 0) difat.push(v); } succ = sd.getInt32(sett - 4, true); }
  const fat: number[] = [];
  for (const s of difat) { const sd = new DataView(settore(s).buffer, settore(s).byteOffset, sett); for (let i = 0; i < sett / 4; i++) fat.push(sd.getInt32(i * 4, true)); }
  const catena = (inizio: number, tab: number[]) => { const out: number[] = []; for (let s = inizio; s >= 0 && out.length < 1e6; s = tab[s]) out.push(s); return out; };
  const leggiCatena = (inizio: number) => { const ss = catena(inizio, fat); const o = new Uint8Array(ss.length * sett); ss.forEach((s, i) => o.set(settore(s), i * sett)); return o; };
  const dir = leggiCatena(dv.getInt32(48, true));
  const ddv = new DataView(dir.buffer);
  let wb: { start: number; size: number } | null = null, radice = { start: -1, size: 0 };
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const lun = ddv.getUint16(o + 64, true);
    const nome = new TextDecoder('utf-16le').decode(dir.subarray(o, o + Math.max(0, lun - 2)));
    const e = { start: ddv.getInt32(o + 116, true), size: ddv.getUint32(o + 120, true) };
    if (dir[o + 66] === 5) radice = e;
    if (nome === 'Workbook' || nome === 'Book') wb = e;
  }
  if (!wb) throw new Error('File .xls non valido');
  let stream: Uint8Array;
  if (wb.size >= dv.getUint32(56, true)) stream = leggiCatena(wb.start).subarray(0, wb.size);
  else {
    // Stream piccolo: sta nel "mini stream" della radice.
    const miniFat: number[] = [];
    const mf = leggiCatena(dv.getInt32(60, true)); const mdv = new DataView(mf.buffer);
    for (let i = 0; i < mf.length / 4; i++) miniFat.push(mdv.getInt32(i * 4, true));
    const ms = leggiCatena(radice.start);
    const ss = catena(wb.start, miniFat);
    stream = new Uint8Array(ss.length * mini);
    ss.forEach((s, i) => stream.set(ms.subarray(s * mini, (s + 1) * mini), i * mini));
    stream = stream.subarray(0, wb.size);
  }
  return leggiBiff(stream);
}

function leggiBiff(s: Uint8Array): Tabella {
  const dv = new DataView(s.buffer, s.byteOffset, s.byteLength);
  const sst: string[] = [];
  const out: Tabella = [];
  let fogli = 0;
  const metti = (r: number, c: number, v: CellaLetta) => { (out[r] ??= [])[c] = v; };
  const rk = (v: number) => { let n = (v & 2) ? (v >> 2) : new DataView(new Uint32Array([0, v & 0xfffffffc]).buffer).getFloat64(0, true); if (v & 1) n /= 100; return n; };
  let p = 0;
  while (p + 4 <= s.length) {
    const tipo = dv.getUint16(p, true), lun = dv.getUint16(p + 2, true);
    let d = p + 4;
    if (tipo === 0x0809) { fogli++; if (fogli > 2) break; } // BOF: 1 = workbook, 2 = primo foglio
    else if (tipo === 0x00fc) {
      // SST: stringhe condivise, possono continuare nei record CONTINUE successivi.
      const parti: [number, number][] = [[d + 8, d + lun]];
      let q = d + lun;
      while (q + 4 <= s.length && dv.getUint16(q, true) === 0x003c) { const l = dv.getUint16(q + 2, true); parti.push([q + 4, q + 4 + l]); q += 4 + l; }
      const n = dv.getUint32(d + 4, true);
      let pi = 0, pos = parti[0][0];
      const avanza = () => { if (pos >= parti[pi][1] && pi + 1 < parti.length) { pi++; pos = parti[pi][0]; } };
      for (let i = 0; i < n; i++) {
        avanza();
        let car = dv.getUint16(pos, true); let fl = s[pos + 2]; pos += 3;
        let ricco = 0, est = 0;
        if (fl & 8) { ricco = dv.getUint16(pos, true); pos += 2; }
        if (fl & 4) { est = dv.getUint32(pos, true); pos += 4; }
        let t = '';
        while (car > 0) {
          avanza();
          if (pos >= parti[pi][1]) break;
          if (t.length && pos === parti[pi][0]) { fl = s[pos]; pos++; } // nuovo CONTINUE: nuovo byte di opzioni
          const larg = fl & 1 ? 2 : 1;
          const disp = Math.min(car, Math.floor((parti[pi][1] - pos) / larg));
          t += larg === 2 ? new TextDecoder('utf-16le').decode(s.subarray(pos, pos + disp * 2)) : Array.from(s.subarray(pos, pos + disp), (x) => String.fromCharCode(x)).join('');
          pos += disp * larg; car -= disp;
          if (car > 0) { pi++; if (pi >= parti.length) break; pos = parti[pi][0]; fl = s[pos]; pos++; }
        }
        sst.push(t);
        let salta = ricco * 4 + est;
        while (salta > 0) { avanza(); const k = Math.min(salta, parti[pi][1] - pos); pos += k; salta -= k; if (k === 0) break; }
      }
      p = q; continue;
    } else if (fogli === 2) {
      if (tipo === 0x00fd) metti(dv.getUint16(d, true), dv.getUint16(d + 2, true), sst[dv.getUint32(d + 6, true)] ?? '');
      else if (tipo === 0x0203) metti(dv.getUint16(d, true), dv.getUint16(d + 2, true), dv.getFloat64(d + 6, true));
      else if (tipo === 0x027e) metti(dv.getUint16(d, true), dv.getUint16(d + 2, true), rk(dv.getInt32(d + 6, true)));
      else if (tipo === 0x00bd) {
        const r = dv.getUint16(d, true); const c0 = dv.getUint16(d + 2, true); const nc = (lun - 6) / 6;
        for (let i = 0; i < nc; i++) metti(r, c0 + i, rk(dv.getInt32(d + 4 + i * 6 + 2, true)));
      } else if (tipo === 0x0204) {
        const l = dv.getUint16(d + 6, true), f = s[d + 8];
        metti(dv.getUint16(d, true), dv.getUint16(d + 2, true), f & 1 ? new TextDecoder('utf-16le').decode(s.subarray(d + 9, d + 9 + l * 2)) : Array.from(s.subarray(d + 9, d + 9 + l), (x) => String.fromCharCode(x)).join(''));
      } else if (tipo === 0x000a) break; // EOF del primo foglio
    }
    p = d + lun;
  }
  return Array.from(out, (r) => Array.from(r ?? [], (x) => x ?? null));
}

// Alcune banche esportano un ".xls" che in realtà è una tabella HTML.
function leggiHtml(t: string): Tabella {
  const doc = new DOMParser().parseFromString(t, 'text/html');
  return Array.from(doc.querySelectorAll('tr')).map((tr) => Array.from(tr.querySelectorAll('td,th')).map((c) => (c.textContent ?? '').trim()));
}

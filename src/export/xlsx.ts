// Generatore minimo di file .xlsx (Office Open XML), senza librerie esterne.
// Supporta: più fogli, testi, numeri, date, formule con valore già calcolato, stili essenziali,
// larghezza colonne e righe/colonne bloccate. Il file è uno zip "stored" (non compresso).

export type Stile = 'normale' | 'grassetto' | 'data' | 'euro' | 'euroGrassetto' | 'percentuale' | 'titolo' | 'intestazione' | 'acapo';
const STILI: Stile[] = ['normale', 'grassetto', 'data', 'euro', 'euroGrassetto', 'percentuale', 'titolo', 'intestazione', 'acapo'];

export interface Cella { v?: string | number | null; f?: string; s?: Stile }
export interface Foglio {
  nome: string;
  celle: Map<string, Cella>; // "B3" → cella
  larghezze?: Record<number, number>; // colonna (1 = A) → larghezza in caratteri
  blocca?: { righe: number; colonne: number };
}

export const colonna = (n: number) => { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
export const rif = (col: number, riga: number) => `${colonna(col)}${riga}`;

export function nuovoFoglio(nome: string): Foglio { return { nome: nome.slice(0, 31), celle: new Map() }; }
export function scrivi(f: Foglio, col: number, riga: number, c: Cella | string | number | null | undefined) {
  if (c === undefined || c === null || c === '') return;
  f.celle.set(rif(col, riga), typeof c === 'object' ? c : { v: c });
}

// Data → numero di serie Excel.
export const serieData = (iso: string) => {
  const [a, m, g] = iso.split('-').map(Number);
  return Math.round((Date.UTC(a, m - 1, g) - Date.UTC(1899, 11, 30)) / 86400000);
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const numero = (n: number) => (Number.isFinite(n) ? String(Math.round(n * 1e6) / 1e6) : '0');

function xmlFoglio(f: Foglio): string {
  const righe = new Map<number, [number, string, Cella][]>();
  for (const [r, c] of f.celle) {
    const m = r.match(/^([A-Z]+)(\d+)$/)!;
    const col = m[1].split('').reduce((t, ch) => t * 26 + ch.charCodeAt(0) - 64, 0);
    const riga = Number(m[2]);
    if (!righe.has(riga)) righe.set(riga, []);
    righe.get(riga)!.push([col, r, c]);
  }
  const dati = [...righe.entries()].sort((a, b) => a[0] - b[0]).map(([riga, celle]) => {
    const xs = celle.sort((a, b) => a[0] - b[0]).map(([, r, c]) => {
      const s = STILI.indexOf(c.s ?? 'normale');
      const sa = s > 0 ? ` s="${s}"` : '';
      if (c.f !== undefined) {
        const v = typeof c.v === 'number' ? `<v>${numero(c.v)}</v>` : '';
        return `<c r="${r}"${sa}><f>${esc(c.f)}</f>${v}</c>`;
      }
      if (typeof c.v === 'number') return `<c r="${r}"${sa}><v>${numero(c.v)}</v></c>`;
      return `<c r="${r}"${sa} t="inlineStr"><is><t xml:space="preserve">${esc(String(c.v ?? ''))}</t></is></c>`;
    }).join('');
    return `<row r="${riga}">${xs}</row>`;
  }).join('');
  const b = f.blocca;
  const pane = b && (b.righe || b.colonne)
    ? `<sheetViews><sheetView workbookViewId="0"><pane${b.colonne ? ` xSplit="${b.colonne}"` : ''}${b.righe ? ` ySplit="${b.righe}"` : ''} topLeftCell="${rif(b.colonne + 1, b.righe + 1)}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>`
    : '';
  const cols = f.larghezze && Object.keys(f.larghezze).length
    ? `<cols>${Object.entries(f.larghezze).sort((a, b) => Number(a[0]) - Number(b[0])).map(([c, w]) => `<col min="${c}" max="${c}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}${cols}<sheetData>${dati}</sheetData></worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00"/><numFmt numFmtId="166" formatCode="0%"/></numFmts>
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE3F0EE"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

export async function creaXlsx(fogli: Foglio[]): Promise<Uint8Array> {
  const file: [string, string][] = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${fogli.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${fogli.map((f, i) => `<sheet name="${esc(f.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${fogli.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${fogli.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ...fogli.map((f, i) => [`xl/worksheets/sheet${i + 1}.xml`, xmlFoglio(f)] as [string, string]),
  ];
  return zip(file.map(([n, t]) => [n, new TextEncoder().encode(t)]));
}

async function deflate(d: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const s = new Blob([d]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  } catch { return null; }
}

// ---------- Zip "stored" ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (d: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

async function zip(file: [string, Uint8Array][]): Promise<Uint8Array> {
  const locali: Uint8Array[] = [], centrali: Uint8Array[] = [];
  let offset = 0;
  for (const [nome, grezzi] of file) {
    const n = new TextEncoder().encode(nome);
    const crc = crc32(grezzi);
    const compressi = await deflate(grezzi);
    const metodo = compressi ? 8 : 0;
    const dati = compressi ?? grezzi;
    const loc = new DataView(new ArrayBuffer(30));
    loc.setUint32(0, 0x04034b50, true); loc.setUint16(4, 20, true); loc.setUint16(6, 0x0800, true); loc.setUint16(8, metodo, true);
    loc.setUint16(10, 0, true); loc.setUint16(12, 0x21, true); loc.setUint32(14, crc, true);
    loc.setUint32(18, dati.length, true); loc.setUint32(22, grezzi.length, true); loc.setUint16(26, n.length, true); loc.setUint16(28, 0, true);
    locali.push(new Uint8Array(loc.buffer), n, dati);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true); cen.setUint16(10, metodo, true);
    cen.setUint16(12, 0, true); cen.setUint16(14, 0x21, true); cen.setUint32(16, crc, true); cen.setUint32(20, dati.length, true); cen.setUint32(24, grezzi.length, true);
    cen.setUint16(28, n.length, true); cen.setUint32(42, offset, true);
    centrali.push(new Uint8Array(cen.buffer), n);
    offset += 30 + n.length + dati.length;
  }
  const dimCentrale = centrali.reduce((t, x) => t + x.length, 0);
  const fine = new DataView(new ArrayBuffer(22));
  fine.setUint32(0, 0x06054b50, true); fine.setUint16(8, file.length, true); fine.setUint16(10, file.length, true);
  fine.setUint32(12, dimCentrale, true); fine.setUint32(16, offset, true);
  const parti = [...locali, ...centrali, new Uint8Array(fine.buffer)];
  const out = new Uint8Array(parti.reduce((t, x) => t + x.length, 0));
  let p = 0; for (const x of parti) { out.set(x, p); p += x.length; }
  return out;
}

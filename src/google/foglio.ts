// Operazioni su Drive e Sheets: trovare o creare il foglio della contabilità, leggerlo, scriverlo.
import { api } from './auth';
import { SCHEDE, type NomeScheda, type Riga, type Valore } from './schema';

const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface InfoFoglio { id: string; nome: string; link: string }

// Le contabilità si riconoscono dalle proprietà nascoste che l'app scrive sul file (non dal nome, che l'utente può cambiare).
export async function trovaFoglio(contabilita: string): Promise<InfoFoglio | null> {
  const q = encodeURIComponent(`appProperties has { key='bilancio' and value='${contabilita}' } and trashed=false`);
  const r = await api<{ files: { id: string; name: string; webViewLink: string }[] }>(`${DRIVE}?q=${q}&fields=files(id,name,webViewLink)&orderBy=createdTime`);
  const f = r.files?.[0];
  return f ? { id: f.id, nome: f.name, link: f.webViewLink } : null;
}

async function trovaOCreaCartella(): Promise<string> {
  const q = encodeURIComponent(`appProperties has { key='bilancio' and value='cartella' } and trashed=false`);
  const r = await api<{ files: { id: string }[] }>(`${DRIVE}?q=${q}&fields=files(id)`);
  if (r.files?.[0]) return r.files[0].id;
  const c = await api<{ id: string }>(DRIVE, {
    method: 'POST',
    body: JSON.stringify({ name: 'Bilancio', mimeType: 'application/vnd.google-apps.folder', appProperties: { bilancio: 'cartella' } }),
  });
  return c.id;
}

export async function creaFoglio(contabilita: string, titolo: string): Promise<InfoFoglio> {
  const cartella = await trovaOCreaCartella();
  const nomi = Object.keys(SCHEDE) as NomeScheda[];
  const s = await api<{ spreadsheetId: string; spreadsheetUrl: string; sheets: { properties: { sheetId: number; title: string } }[] }>(SHEETS, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: titolo, locale: 'it_IT', timeZone: 'Europe/Rome' },
      sheets: nomi.map((n) => ({ properties: { title: n, gridProperties: { frozenRowCount: 1 } } })),
    }),
  });
  // Intestazioni in grassetto.
  await api(`${SHEETS}/${s.spreadsheetId}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: s.sheets.map((sh) => ({
        repeatCell: { range: { sheetId: sh.properties.sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' },
      })),
    }),
  });
  await scriviIntervalli(s.spreadsheetId, nomi.map((n) => ({ range: `${n}!A1`, values: [SCHEDE[n] as unknown as Riga] })));
  // Sposta nella cartella "Bilancio" e marca il file come contabilità dell'app.
  await api(`${DRIVE}/${s.spreadsheetId}?addParents=${cartella}&removeParents=root&fields=id`, {
    method: 'PATCH',
    body: JSON.stringify({ appProperties: { bilancio: contabilita } }),
  });
  return { id: s.spreadsheetId, nome: titolo, link: s.spreadsheetUrl };
}

// Aggiunge le schede mancanti (es. "Previsioni" su un foglio creato da una versione precedente dell'app).
export async function assicuraSchede(id: string) {
  const r = await api<{ sheets: { properties: { title: string } }[] }>(`${SHEETS}/${id}?fields=sheets.properties.title`);
  const presenti = new Set(r.sheets.map((x) => x.properties.title));
  const mancanti = (Object.keys(SCHEDE) as NomeScheda[]).filter((n) => !presenti.has(n));
  if (mancanti.length === 0) return;
  await api(`${SHEETS}/${id}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ requests: mancanti.map((n) => ({ addSheet: { properties: { title: n, gridProperties: { frozenRowCount: 1 } } } })) }),
  });
  await scriviIntervalli(id, mancanti.map((n) => ({ range: `${n}!A1`, values: [SCHEDE[n] as unknown as Riga] })));
}

export async function leggiSchede(id: string, nomi: NomeScheda[]): Promise<Record<NomeScheda, Valore[][]>> {
  const q = nomi.map((n) => `ranges=${encodeURIComponent(n)}`).join('&');
  const r = await api<{ valueRanges: { values?: Valore[][] }[] }>(`${SHEETS}/${id}/values:batchGet?${q}&valueRenderOption=UNFORMATTED_VALUE&majorDimension=ROWS`);
  const out = {} as Record<NomeScheda, Valore[][]>;
  nomi.forEach((n, i) => { out[n] = r.valueRanges?.[i]?.values ?? []; });
  return out;
}

export async function scriviIntervalli(id: string, data: { range: string; values: Riga[] }[]) {
  if (data.length === 0) return;
  // A blocchi, per restare sotto i limiti di dimensione delle richieste.
  for (let i = 0; i < data.length; i += 500) {
    await api(`${SHEETS}/${id}/values:batchUpdate`, { method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data: data.slice(i, i + 500) }) });
  }
}

export async function aggiungiRighe(id: string, scheda: NomeScheda, righe: Riga[]) {
  for (let i = 0; i < righe.length; i += 2000) {
    await api(`${SHEETS}/${id}/values/${encodeURIComponent(`${scheda}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
      method: 'POST',
      body: JSON.stringify({ values: righe.slice(i, i + 2000) }),
    });
  }
}

// Riscrive un'intera scheda (intestazioni comprese): usata per conti, categorie, budget e impostazioni.
export async function riscriviScheda(id: string, scheda: NomeScheda, intestazioni: readonly string[], righe: Riga[]) {
  await api(`${SHEETS}/${id}/values:batchClear`, { method: 'POST', body: JSON.stringify({ ranges: [scheda] }) });
  await aggiungiRighe(id, scheda, [intestazioni as unknown as Riga, ...righe]);
}

// ---------- Export su Drive ----------
async function trovaOCreaCartellaExport(): Promise<string> {
  const q = encodeURIComponent(`appProperties has { key='bilancio' and value='export' } and trashed=false`);
  const r = await api<{ files: { id: string }[] }>(`${DRIVE}?q=${q}&fields=files(id)`);
  if (r.files?.[0]) return r.files[0].id;
  const padre = await trovaOCreaCartella();
  const c = await api<{ id: string }>(DRIVE, {
    method: 'POST',
    body: JSON.stringify({ name: 'Export', mimeType: 'application/vnd.google-apps.folder', parents: [padre], appProperties: { bilancio: 'export' } }),
  });
  return c.id;
}

export async function esisteExport(nome: string): Promise<boolean> {
  const cartella = await trovaOCreaCartellaExport();
  const q = encodeURIComponent(`'${cartella}' in parents and name='${nome.replace(/'/g, "\\'")}' and trashed=false`);
  const r = await api<{ files: { id: string }[] }>(`${DRIVE}?q=${q}&fields=files(id)`);
  return (r.files?.length ?? 0) > 0;
}

// Carica un file (es. l'export .xlsx) nella cartella Bilancio/Export del Drive.
export async function caricaSuDrive(nome: string, dati: Uint8Array, mime: string): Promise<string> {
  const cartella = await trovaOCreaCartellaExport();
  const confine = `bilancio${Date.now()}`;
  const meta = JSON.stringify({ name: nome, parents: [cartella] });
  const inizio = new TextEncoder().encode(`--${confine}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${confine}\r\nContent-Type: ${mime}\r\n\r\n`);
  const fine = new TextEncoder().encode(`\r\n--${confine}--`);
  const corpo = new Uint8Array(inizio.length + dati.length + fine.length);
  corpo.set(inizio, 0); corpo.set(dati, inizio.length); corpo.set(fine, inizio.length + dati.length);
  const r = await api<{ id: string; webViewLink: string }>('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink', {
    method: 'POST', body: corpo, headers: { 'Content-Type': `multipart/related; boundary=${confine}` },
  });
  return r.webViewLink;
}

# Ramo «prodotto»

Punto di partenza per trasformare Bilancio in un'app pubblica (App Store e Play Store).
Nato dal ramo `main` il 6 dicembre 2026 (versione con rate dei mutui intere tra le spese).

## Regole tra i due rami
- `main` = l'app personale in uso (pubblicata su GitHub Pages). Qui non si lavora sul prodotto.
- `prodotto` = il progetto dell'app pubblica. Nessuna pubblicazione automatica da questo ramo.
- Nessun passaggio di codice o idee tra i due rami senza una richiesta esplicita dell'utente
  («porta questa funzione anche su…»). In quel caso si riporta la singola modifica (cherry-pick o riscrittura),
  mai un merge completo.

## Cosa contiene già (da main)
- PWA React + TypeScript (esbuild), dati sul telefono (IndexedDB) e su Google Sheets (permesso drive.file).
- Contabilità Personale e Famiglia condivisa (Google Picker), spese comuni, regola i conti, doppioni.
- Movimenti, import da banca (xlsx/csv/xls), spese proposte dalle email (Apps Script + ntfy).
- Bilancio, Budget con run rate e proposta, Cash flow con previsioni, Patrimonio (investimenti, start-up,
  previdenza, immobili, debiti con piano rate), Report, Istruzioni con icone (i).
- Privacy: cifre nascoste, PIN e biometria.

## Temi da affrontare per il prodotto (da discutere)
- Account e dati: backend proprio o resta Google Drive? Accesso con Apple/Google, verifica dell'app Google (OAuth).
- Impacchettamento per gli store (es. Capacitor/TWA) e requisiti di Apple e Google.
- Onboarding generico al posto dei file di avvio personali; categorie predefinite; multi-valuta e lingue.
- Import bancari: formati generici o aggregatori (PSD2/open banking).
- Modello di business, privacy policy, GDPR, termini d'uso.
- Funzioni ora legate a strumenti personali (script email, formati dei broker) da ripensare.

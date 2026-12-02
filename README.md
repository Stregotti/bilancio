# Bilancio

App personale (PWA, Android e iOS) per gestire la contabilità personale e di famiglia come un bilancio d'impresa:

- **Conto Economico**: entrate, spese per categoria, budget e scostamenti; il risparmio è l'utile netto.
- **Cash Flow**: previsto vs consuntivo per periodo stipendio.
- **Stato Patrimoniale**: saldi di conti e carte, crediti verso la Famiglia (investimenti e immobili in fase 2).
- **Nota integrativa**: istruzioni e note.

App: **https://stregotti.github.io/bilancio/**: aprila dal telefono e scegli "Aggiungi a schermata Home".

## Privacy

Questo repository è **pubblico** e contiene **solo il codice**. Mai dati personali, export, Excel, chiavi o token.
I dati stanno sul telefono (IndexedDB) e, dalla prossima fase, nei Google Sheet sul Google Drive di ciascun utente.

## Stato

| Fase | Contenuto | Stato |
| --- | --- | --- |
| 1a | Inserimento, movimenti, conti e carte, categorie, budget, Home, Conto Economico, export | in corso: manca la sincronizzazione con Google Drive |
| 1b | Ricorrenti, Cash Flow, nota integrativa, import storico Excel, export con layout Excel, import CSV | da fare |
| 1c | Contabilità di Famiglia, spese comuni, "Regola i conti" | da fare |
| 2 | Patrimonio, OCR scontrini, proposte da Gmail, contabilità della moglie | da fare |

Specifiche complete: documento "App Bilancio Personale — Specifiche" (privato, su claude.ai).

## Sviluppo

- `npm install` e poi `npm run build`: crea `dist/` con esbuild (React 19 + TypeScript).
- `npm run dev`: build e server locale su http://localhost:8080/.
- Ogni push su `main` pubblica automaticamente su GitHub Pages (`.github/workflows/deploy.yml`).

Struttura:

```
src/data/   modello dati, archivio locale, calcoli (periodi, saldi, budget)
src/screens Home, Inserimento, Movimenti, Report, Altro (Stato Patrimoniale e impostazioni)
src/ui/     componenti comuni, icone, navigazione
public/     index.html, manifest, service worker, icone
```

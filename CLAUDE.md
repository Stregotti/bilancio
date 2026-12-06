# Istruzioni per Claude

> **Ramo `prodotto`:** progetto dell'app pubblica (vedi `docs/PRODOTTO.md`). Non fare merge con `main` (app personale) e non riportare modifiche tra i due rami senza richiesta esplicita dell'utente.

- Lingua: interfaccia, commenti e messaggi di commit in **italiano**.
- Il repository è **pubblico**: non inserire mai dati personali dell'utente (importi, nomi di banche reali legati ai suoi conti, Excel, export, chiavi API, token). I dati di esempio devono essere inventati e generici.
- L'utente non è uno sviluppatore: spiegare le modifiche in termini di funzionalità, non di codice.
- Import dei dati da Excel: per ogni anomalia chiedere conferma all'utente prima di modificare qualsiasi dato.
- Build: `node build.mjs` (esbuild). Nessun type-check nel build di produzione, quindi provare l'app in un browser headless prima di pubblicare.
- Stile: dal mockup v0.1 (colori in `src/styles.css`), testo minimo, touch target ≥ 44 px.
- Modello dati e logiche: `src/data/types.ts` e `src/data/calc.ts` seguono le specifiche v0.1 (sezioni 3 e 4). Importi positivi, segno dato dal tipo; rettifiche = importi negativi su spese.

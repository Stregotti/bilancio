# Ramo «prodotto»

Progetto per trasformare Bilancio in un'app pubblica su App Store e Play Store.
Nato dal ramo `main` il 6 dicembre 2026 (versione con rate dei mutui intere tra le spese).

## Regole tra i due rami
- `main` = l'app personale in uso (pubblicata su GitHub Pages). Qui non si lavora sul prodotto.
- `prodotto` = il progetto dell'app pubblica. Nessuna pubblicazione automatica da questo ramo.
- Nessun passaggio di codice o idee tra i due rami senza una richiesta esplicita dell'utente
  («porta questa funzione anche su…»). In quel caso si riporta la singola modifica (cherry-pick o riscrittura),
  mai un merge completo.
- Ricerca di mercato, previsioni e costi stanno in un documento privato, non in questo repository pubblico.

## Scelte prese (6 dicembre 2026)
| Tema | Scelta |
| --- | --- |
| Dati | Sul telefono, senza account e senza server nostro. Backup e passaggio tra dispositivi sul cloud dell'utente (iCloud su iPhone, Google Drive su Android). |
| Modello di ricavo | Gratis + Premium in abbonamento, con alternativa una tantum. Prezzi da definire dopo il lancio. |
| Mercato | Internazionale fin dalla prima versione. |
| Lancio | Prima una versione gratuita per misurare download e utilizzo, poi Premium. |

## Posizionamento
«Il bilancio di famiglia, tenuto come quello di un'azienda. E i dati restano tuoi.»
- Per chi oggi tiene i conti di casa su un foglio di calcolo: famiglie, coppie con conti separati e uno comune,
  manager e professionisti.
- Distintivo: conto economico, stato patrimoniale, cash flow; periodo che parte dallo stipendio; «regola i conti»
  tra i componenti; patrimonio con capitale e rendimento; nessun account; export completo in Excel.

## Gratis e Premium (bozza)
- **Gratis:** una contabilità, conti e carte, inserimento, categorie, budget, report mensile, export di tutti i dati.
- **Premium:** Famiglia condivisa e regola i conti, patrimonio, cash flow con previsioni, run rate e proposta di
  budget, import da file della banca, backup automatico, lettura degli scontrini sul telefono.

## Tappe
1. **App generica** — togliere ciò che è legato all'uso personale (elenco sotto), avvio guidato al primo uso,
   categorie predefinite neutre, modalità semplice.
2. **Lingue e valute** — testi fuori dal codice, inglese come seconda lingua, poi spagnolo, tedesco, francese;
   valuta e formato numeri dal telefono, multi-valuta per i conti.
3. **Dati senza Google** — archivio sul telefono come oggi; backup automatico su iCloud / Google Drive dell'utente;
   nuova condivisione della Famiglia (da decidere, vedi domande aperte).
4. **App per gli store** — impacchettamento con Capacitor (stesso codice per iOS e Android) e funzioni native:
   biometria, notifiche delle scadenze, widget, condivisione di file, riconoscimento testo degli scontrini sul
   telefono. Serve a superare la revisione Apple (un sito impacchettato senza funzioni native viene respinto).
5. **Pubblicazione gratuita** — nome e icona, schede degli store in 5 lingue, informativa privacy e termini,
   etichette privacy di Apple e Google («nessun dato raccolto»).
6. **Premium** — acquisti in-app (abbonamento e una tantum), prova gratuita, Condivisione in famiglia.

## Da togliere o ripensare (inventario dal codice di `main`)
| Elemento | Dove | Cosa fare |
| --- | --- | --- |
| Accesso Google e salvataggio su Google Sheets | `src/google/*`, `src/data/sync.ts`, `src/screens/Drive.tsx` | Sostituire con backup su file / cloud dell'utente |
| Condivisione Famiglia via Google Picker | `src/screens/Famiglia.tsx`, `src/data/famiglia.ts` | Ripensare senza Google (domanda aperta) |
| Spese proposte dalle email (Apps Script + ntfy) | `strumenti/proposte-email.gs`, `src/screens/Proposte.tsx`, `src/data/istruzioni.ts` | Togliere dalla prima versione |
| File di avvio preparato dall'Excel | `src/data/store.ts`, `src/screens/Altro.tsx` | Sostituire con avvio guidato e import CSV/Excel generico |
| Categorie di partenza con voci personali | `src/data/defaults.ts` | Albero neutro e traducibile |
| Formati di import di banche e broker specifici | `src/importa/banca.ts`, `src/importa/valori.ts` | Import generico con mappatura delle colonne |
| Client ID del progetto Google personale | `src/google/config.ts` | Togliere |
| Testi solo in italiano, euro fisso | ovunque | Tappa 2 |

Fatto:
- i dati di esempio usano cifre inventate e diverse da quelle reali;
- 16 dicembre 2026: portate da `main` le 14 novità dall'8 al 16 dicembre (Famiglia stile Tricount e conguagli,
  giroconti tra contabilità, operazioni sul Patrimonio, vincolato per i figli, budget modificabile, notifiche,
  acquisti online dalle email). Le notifiche nel prodotto sono generate dall'app sul dispositivo, senza ntfy;
  negli esempi delle istruzioni il nome di banca reale è sostituito da «Conto casa».

Prossimo passo: sfoltire le funzioni troppo legate al caso personale, separandole da quelle utili a chiunque.

## Domande aperte
- Famiglia senza server: file condiviso in una cartella iCloud/Drive comune, condivisione nativa di iCloud
  (solo iPhone), oppure un piccolo servizio di sincronizzazione cifrato (costo mensile)?
- Nome commerciale e marchio (verificare che «Bilancio» sia libero sugli store e come dominio).
- Chi pubblica: account sviluppatore personale o di una società; requisiti fiscali prima di vendere.

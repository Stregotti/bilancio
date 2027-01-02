// Testi della sezione Istruzioni (Altro → Istruzioni), per ambito d'uso.
// Ogni scheda ha un id: le icone (i) dell'app aprono «capitolo/scheda».
// **testo** = nome di un pulsante o di una voce, mostrato in grassetto.

export interface ContestoIstruzioni {
  proposte: boolean;          // arrivano spese dalle email (script attivo)
  investimenti: boolean;
  startup: boolean;
  previdenza: boolean;
  immobiliare: boolean;
  debiti: boolean;
  famiglia: boolean;          // contabilità di Famiglia impostata
  famigliaCondivisa: boolean; // questo telefono si è unito alla Famiglia di un altro
}

export interface Scheda { id: string; titolo: string; righe: string[]; visibile?: (c: ContestoIstruzioni) => boolean }
export interface Capitolo { id: string; titolo: string; schede: Scheda[]; visibile?: (c: ContestoIstruzioni) => boolean }

export const ISTRUZIONI: Capitolo[] = [
  {
    id: 'primi', titolo: 'Primi passi', schede: [
      { id: 'installare', titolo: "Installare l'app", righe: [
        "iPhone: apri l'indirizzo dell'app in Safari → Condividi → **Aggiungi alla schermata Home**. Android: Chrome → ⋮ → **Installa app**.",
        'Quando compare «Nuova versione disponibile» tocca **Aggiorna**.',
      ] },
      { id: 'contabilita', titolo: 'Personale e Famiglia', righe: [
        "Due contabilità separate: la tua (verde) e quella di casa (blu). Si passa dall'una all'altra con la pillola in alto a sinistra in Home.",
        "Il pulsante **+** e tutte le sezioni lavorano sulla contabilità attiva; l'etichetta Personale/Famiglia in testata ricorda dove sei.",
      ], visibile: (c) => c.famiglia },
      { id: 'drive', titolo: 'Google Drive e sincronizzazione', righe: [
        'I dati stanno sul telefono e in un foglio Google nel tuo Drive («Bilancio — Personale», «Bilancio — Famiglia»).',
        "Collega da **Altro → Google Drive**; la sincronizzazione è automatica, oppure **Sincronizza ora**. L'app funziona anche offline e allinea dopo.",
        "Ogni mese l'app salva una copia Excel nella cartella Export su Drive.",
      ] },
      { id: 'privacy', titolo: 'Privacy', righe: [
        "L'occhio in Home (e nella schermata del PIN, prima di entrare) nasconde o mostra le cifre (•••• €). L'app **ricorda l'ultima scelta**; in **Impostazioni → Privacy** puoi invece farla aprire sempre con le cifre visibili o sempre nascoste.",
        "**PIN e impronta/volto:** blocco all'apertura e dopo il tempo che scegli con l'app in secondo piano.",
      ] },
    ],
  },
  {
    id: 'home', titolo: 'Home', schede: [
      { id: 'home', titolo: 'Cosa mostra', righe: [
        'Il numero grande è il **totale spese del mese** (nel Personale le sole spese tue), con la barra del budget e quanto resta. Sotto tre riquadri: entrate, contributi e risparmio (in Famiglia: avanzo). Tocca **Entrate** o **Alla Famiglia** (in Famiglia: **Pagate da voi**) per l\'elenco di quei movimenti nel periodo, **Risparmio** (o Avanzo) per il Bilancio.',
        "Nel Personale **Alla Famiglia** divide i contributi in **ordinari** (i versamenti pianificati, es. la quota per il mutuo) e **straordinari** (spese comuni anticipate o abbuonate e conguagli, meno i rimborsi ricevuti).",
        "In Famiglia **Pagate da voi** sono le spese pagate dai vostri conti personali (contributi straordinari); sotto **Entrate** vedi i contributi ordinari arrivati dai vostri conti.",
        "Le frecce cambiano mese; il periodo segue il giorno di inizio scelto in Impostazioni (es. dall'accredito dello stipendio).",
        'In basso le cinque sezioni; il **+** al centro aggiunge un movimento da qualsiasi schermata. In alto a destra: **Report** (grafici), **Altro** e la (i) delle istruzioni.',
      ] },
      { id: 'dafare', titolo: 'Da registrare e Da fare', righe: [
        "**Da registrare:** addebiti delle carte e spese ricorrenti arrivati a scadenza. **Conferma** li registra; **Altro importo** se la cifra è diversa.",
        '**Da fare:** ciò che chiede un tuo tocco, come spese dalle email da confermare, spese comuni da regolare con la Famiglia, possibili doppioni.',
        'Tocca la voce per andare alla pagina dove sistemarla.',
      ] },
    ],
  },
  {
    id: 'movimenti', titolo: 'Movimenti', schede: [
      { id: 'inserire', titolo: 'Inserire un movimento (+)', righe: [
        'Scegli **Spesa**, **Entrata** o **Giroconto**.',
        "Digita l'importo sul tastierino, controlla data e conto.",
        'Tocca la categoria tra le **più usate** o apri **Tutte le categorie**; aggiungi una descrizione se serve.',
        '**Salva**, oppure **Salva e nuovo** per inserirne un altro.',
      ] },
      { id: 'rettifica', titolo: 'Rettifica', righe: [
        'Riduce la spesa di quella categoria: rimborsi, resi, ammanchi recuperati.',
      ] },
      { id: 'comune', titolo: 'Spesa comune', righe: [
        'Una spesa della Famiglia pagata da te.',
        'Va **per intero** nella Famiglia (scegli solo la categoria della Famiglia) e non conta tra le tue spese: la divisione tra voi la fa il **Saldo tra voi**, secondo le quote (di solito 50/50).',
        'Se una parte della spesa è solo tua, registrala a parte come spesa personale.',
        'Entra da sola nella Famiglia come «Anticipato da…» e resta un credito fino a **Regola i conti**.',
      ], visibile: (c) => c.famiglia },
      { id: 'categoria-famiglia', titolo: 'Categoria nella Famiglia', righe: [
        "Scegli **prima la tua categoria**, poi attiva **Spesa comune**: l'app propone già la categoria della Famiglia più simile.",
        'Riconosce nomi uguali o abbreviati (es. «Sp. Cond.» → «Spese condominiali», «Arredo» → «Arredamento»); luce, gas e acqua vanno su **Utenze**.',
        'Se non trova nulla di simile propone «Altre spese»: scegli tu dall\'elenco.',
        "Se cambi la categoria proposta, **la volta dopo ripropone la tua scelta** per quella tua categoria (su questo telefono).",
      ], visibile: (c) => c.famiglia },
      { id: 'giroconto', titolo: 'Giroconto e causali', righe: [
        'Spostamento tra due tuoi conti: non è né spesa né entrata.',
        'Con la causale **Contributo Famiglia** il versamento sul conto comune conta nella riga Contributi Famiglia del Bilancio ed entra nella Famiglia come entrata.',
        "Nei campi **Da** e **A** trovi anche i **conti della Famiglia** (es. «Intesa (Famiglia)»), qui, nelle spese ricorrenti e nell'import dell'estratto conto.",
        "**Verso** un conto della Famiglia il giroconto conta sempre come **contributo alla Famiglia**, qualunque causale; **da** un conto della Famiglia al tuo scegli se è una restituzione di contributo o un rimborso di spese anticipate.",
        "Entra da solo anche nella contabilità di Famiglia, sul conto scelto.",
        "Per i contributi vecchi registrati verso un tuo conto, l'app sceglie il conto della Famiglia nominato nella descrizione (es. «Intesa») o quello del contributo precedente simile; puoi cambiarlo in «Arriva sul conto della Famiglia».",
      ] },
      { id: 'carte', titolo: 'Pagamenti con carta', righe: [
        "Si registrano sul conto della carta; l'addebito mensile sul conto corrente lo prevede l'app (vedi Altro → Conti e carte).",
      ] },
      { id: 'elenco', titolo: 'Elenco movimenti', righe: [
        'Tocca un movimento per modificarlo o eliminarlo; la lente cerca in descrizione, categoria, conto, note e **importo** (es. «45» o «45,50»), **in tutti i periodi**.',
        'Le spese comuni senza categoria personale compaiono come «Spesa comune (Famiglia)».',
      ] },
    ],
  },
  {
    id: 'email', titolo: 'Spese dalle email', visibile: (c) => c.proposte, schede: [
      { id: 'come', titolo: 'Come arrivano', righe: [
        'Ogni ora uno script nel tuo account Google legge le email dei fornitori impostati (bollette, avvisi di addebito), ne ricava **importo e scadenza** dal testo o dal PDF e le scrive come proposte.',
        "Ricevi una notifica con l'app **ntfy**.",
      ] },
      { id: 'acquisti', titolo: 'Acquisti online', righe: [
        "Anche le conferme d'ordine (es. Amazon), le ricevute PayPal e gli avvisi della carta diventano proposte, con **negozio** e, se l'email la indica, la **carta** usata.",
        'Se lo stesso acquisto arriva da due email (ordine e ricevuta di pagamento, stesso importo entro 3 giorni), resta **una sola proposta**.',
        "La categoria la scegli tu alla prima conferma: poi l'app la ripropone per lo stesso negozio.",
      ] },
      { id: 'conferma', titolo: 'Confermare o scartare', righe: [
        'Le trovi in **Home → Da fare** e nella pagina **Spese dalle email**: controlla e tocca **Registra**, oppure **Scarta** (in «Già gestite» puoi ripristinarla).',
        "L'app **ricorda** contabilità, conto e categoria scelti per ogni fornitore.",
        "La data proposta è la scadenza: quando importi l'estratto conto, l'addebito vero viene riconosciuto come già presente.",
      ] },
      { id: 'famiglia', titolo: 'Personale o Famiglia', righe: [
        'Scegli in alto nella scheda.',
        'In Famiglia, «**Pagata con**» propone i conti della Famiglia oppure i tuoi conti: «Pagata da me» = spesa comune anticipata.',
      ] },
      { id: 'doppione', titolo: 'Possibile doppione', righe: [
        "Se la stessa spesa è già in Famiglia (stesso importo, entro 7 giorni) l'app mostra chi l'ha registrata: **È la stessa** oppure **Registra comunque**.",
      ] },
      { id: 'fornitori', titolo: 'Nuovi fornitori', righe: [
        'Si aggiungono come regola nello script (Apps Script del foglio «Bilancio — Personale»).',
      ] },
    ],
  },
  {
    id: 'banca', titolo: 'Importa dalla banca', schede: [
      { id: 'import', titolo: 'Importare un estratto', righe: [
        '**Altro → Importa dalla banca:** scegli il file scaricato dalla banca o dalla carta (Excel, CSV o .xls) e il conto a cui si riferisce.',
        "L'app riconosce le colonne e propone la categoria con le **regole imparate** dagli import precedenti.",
        'Sono segnati come **già presenti** i movimenti con stesso importo e data entro 5 giorni.',
        'Controlla, correggi le categorie dove serve e conferma: solo le righe selezionate vengono aggiunte.',
      ] },
      { id: 'riscontro', titolo: 'Riscontro', righe: [
        "Dopo l'import compare l'elenco dei movimenti dell'app senza corrispondenza nel file, da verificare. Il saldo non viene forzato.",
        'I movimenti con data precedente al saldo iniziale del conto vengono esclusi.',
      ] },
    ],
  },
  {
    id: 'bilancio', titolo: 'Bilancio', schede: [
      { id: 'voci', titolo: 'Le righe del Bilancio', righe: [
        'Il conto economico del periodo: **Mese**, **Da inizio anno** o **Anno**. Le frecce scorrono i mesi (vista Mese) o gli anni (le altre due); «torna a oggi» riporta al periodo in corso.',
        'A gennaio e febbraio c\'è anche **Vedi l\'anno precedente completo**, per chiudere i conti dell\'anno appena finito (vale anche in Budget).',
        'Righe: entrate, spese, **contributi alla Famiglia** (i giroconti con quella causale e le spese comuni lasciate come contributo) e **risparmio netto**, in percentuale delle entrate.',
        'Nel Personale, sotto i contributi: quanto è **ordinario** e quanto **straordinario**.',
        "In Famiglia: entrate (di cui i **contributi ordinari** dai vostri conti), **contributi straordinari** (le spese pagate da voi, meno i rimborsi fatti dalla Famiglia), spese e avanzo. L'avanzo conta entrambi i contributi.",
      ] },
      { id: 'categorie', titolo: 'Spese per categoria', righe: [
        'Ogni macro-categoria con la sua quota; tocca per vedere le sottocategorie.',
        'Sotto, le entrate per categoria e le note del mese.',
      ] },
      { id: 'nonspesa', titolo: 'Cosa non è spesa', righe: [
        'Giroconti, spese comuni al 100% e le categorie che vanno nel patrimonio (es. acquisto casa: esce nel cash flow, ma non pesa su spese e budget).',
        "Le rate dei mutui contano **intere** tra le spese, nel budget e nel cash flow. Nel Bilancio la riga «di cui quota capitale» indica la parte che riduce il debito, e «compreso il capitale rimborsato» quanto cresce davvero il patrimonio.",
      ] },
    ],
  },
  {
    id: 'budget', titolo: 'Budget e Cash Flow', schede: [
      { id: 'budget', titolo: 'Budget', righe: [
        'Speso rispetto al budget del periodo, voce per voce: verde sotto il 90%, giallo 90–100%, rosso oltre. Tocca una voce per il dettaglio.',
      ] },
      { id: 'definizione', titolo: 'Definire il budget', righe: [
        '**Altro → Definizione budget**, il link **Modifica il budget** o, nella scheda Budget, **modifica** accanto alla singola voce: importi per macro o sottocategoria, uguali per tutti i mesi oppure mese per mese.',
        'La macro-categoria vale almeno la somma delle sue voci: se la imposti più bassa, al salvataggio sale alla somma. Se è più alta, la differenza copre le voci senza budget o fa da cuscinetto.',
      ] },
      { id: 'runrate', titolo: 'Run rate', righe: [
        'La spesa media mensile degli ultimi 12 mesi chiusi, confrontata con il budget medio mensile; rosso se spendi oltre il 10% in più.',
        'Comprende anche le spese annuali, spalmate sui 12 mesi. Con meno di 6 mesi di storia le medie sono poco affidabili.',
      ] },
      { id: 'proposta', titolo: 'Proponi un budget dalle medie', righe: [
        "Elenca le voci fuori linea con l'importo arrotondato; correggi, togli le spunte, scegli **resto dell'anno** o **anno successivo**, poi **Applica**.",
      ] },
      { id: 'cashflow', titolo: 'Cash flow', righe: [
        'Per ogni periodo: entrate e uscite **previste** contro **effettive**, e la **cassa prevista** a fine periodo.',
        "In alto: saldo conti e carte **a inizio periodo** (uguali in Previsto ed Effettivo), in fondo la situazione **di oggi**. Le spese con carta contano quando le fai; l'**addebito della carta** abbassa i conti e il debito delle carte dello stesso importo, quindi **non cambia la cassa netta**.",
        "Tocca una voce per impostare l'importo previsto e le **partite straordinarie** (es. parte della tredicesima sul conto del mutuo).",
      ] },
      { id: 'scorciatoie', titolo: 'Scorciatoie delle previsioni', righe: [
        '**Previsto = previsto del periodo prima**, **= effettivo del periodo prima**, **Uscite previste = media 12 mesi**.',
        "**Uscite previste = budget** per il periodo, oppure **Tutto l'anno dal budget** (es. a inizio anno); poi si aggiusta a mano con le spese previste e impreviste. Entrate, contributi e partite straordinarie non cambiano.",
        'Su una singola voce di uscita: **Usa la media**.',
      ] },
    ],
  },
  {
    id: 'patrimonio', titolo: 'Patrimonio', schede: [
      { id: 'netto', titolo: 'Patrimonio netto', righe: [
        'Il totale e la torta per classe; tocca una riga di sintesi per aprirne il dettaglio.',
      ] },
      { id: 'usare', titolo: 'Quanto puoi usare', righe: [
        'Liquidità e disponibilità a breve, separate da ciò che è vincolato (fondi pensione, fondi per i figli).',
        "**Liquidità di emergenza** = conti correnti e contanti meno le carte da addebitare. **Disponibilità** = in più i conti deposito e gli investimenti svincolabili.",
        "I **mesi** dividono questi importi per la spesa media mensile degli ultimi 12 mesi. Nel Personale: **spese personali + contributi ricorrenti** alla Famiglia (le spese ricorrenti di tipo contributo, es. la quota del mutuo) **+ spese comuni anticipate − quelle rimborsate** dalla Famiglia. I versamenti una tantum (es. dalla tredicesima) non contano: sono risparmio.",
        "Tocca **Come si calcolano i mesi** sotto il riquadro per vedere le singole voci.",
        "**Contributi ricorrenti**: i movimenti creati dalle **spese ricorrenti** (Altro → Spese ricorrenti) di giroconto verso la Famiglia, e i contributi inseriti a mano con lo stesso importo di una di esse (entro 1 €). Contano solo i movimenti già registrati: una ricorrente da confermare entra dopo la conferma.",
        "**Meno di 12 mesi di dati**: l'app divide per i mesi davvero coperti, dalla prima spesa registrata negli ultimi 12 mesi a oggi (anche non interi, almeno 1). Esempio: prima spesa il 27 settembre, oggi 27 dicembre → 3 mesi; 4.500 € in tutto → 1.500 € al mese. Contano anche le spese importate dallo storico.",
        "Con pochi mesi di dati la media è meno affidabile: una spesa grossa e rara pesa molto di più. Nel dettaglio vedi sempre su quanti mesi è calcolata («ultimi 12 mesi» o «N mesi di dati»).",
      ] },
      { id: 'conti', titolo: 'Liquidità e conti', righe: [
        'Totali per conti correnti, conti deposito, contanti e carte. Il tipo del conto si sceglie in **Altro → Conti e carte**.',
        'La scheda **Conti** mostra i saldi uno per uno; tocca un conto o una carta (anche dalla Home) per vedere **solo i suoi movimenti** (in alto c\'è il nome del conto): da lì puoi anche **allinearne il saldo** o tornare a tutti i movimenti. In alto trovi i **subtotali** di entrate, uscite e netto del mese e **da inizio anno** (lo stesso negli elenchi aperti dai riquadri della Home).',
        'Un addebito della carta già registrato non compare più tra i prossimi addebiti.',
      ] },
      { id: 'investimenti', titolo: 'Investimenti', righe: [
        'Per tipologia (ETF, Azioni…) in ordine alfabetico, con guadagno o perdita sul capitale.',
      ], visibile: (c) => c.investimenti },
      { id: 'operazioni', titolo: 'Comprare, vendere, chiudere', righe: [
        "Nella scheda della posizione, **Operazioni**: **Versa / compra** (l'importo esce dal conto scelto), **Vendi** (l'incassato netto entra sul conto; **Vendo tutto** chiude la posizione, altrimenti scende in proporzione), **Fallita** (va a zero senza movimento sul conto).",
        'Una nuova posizione con **Pagata dal conto** fa uscire il capitale da quel conto.',
        'Questi movimenti cambiano la liquidità e il Cash Flow (voci Investimenti e Disinvestimenti), non il Bilancio. Guadagno o perdita alla chiusura restano nel Patrimonio come **realizzato**.',
        'Dividendi e cedole: registrali come entrata, categoria Proventi finanziari. La previdenza si aggiorna solo con il valore.',
        "**annulla** sull'ultima operazione torna ai valori di prima ed elimina il movimento sul conto.",
      ], visibile: (c) => c.investimenti || c.startup },
      { id: 'aggiorna', titolo: 'Aggiorna valori', righe: [
        'Carica i file del broker (es. elenco titoli, export della gestione) oppure scrivi il valore a mano nella scheda della posizione.',
      ], visibile: (c) => c.investimenti },
      { id: 'startup', titolo: 'Start-up', righe: [
        'Raggruppate per **Viva**, **In osservazione**, **Compromessa**. Le compromesse non contano nel netto (resta il possibile recupero).',
      ], visibile: (c) => c.startup },
      { id: 'previdenza', titolo: 'Previdenza e Immobiliare', righe: [
        "Un valore per posizione, da aggiornare quando arriva l'estratto.",
      ], visibile: (c) => c.previdenza || c.immobiliare },
      { id: 'scadenze', titolo: 'Titoli a scadenza', righe: [
        "Per obbligazioni, titoli di Stato e buoni: nella scheda della posizione apri **Scadenza e rendimento** e indica scadenza, rendimento annuo lordo (cedola o rendimento a scadenza), tipo di tasso, cedola e il conto su cui arriva il rimborso.",
        "Nell'elenco vedi «scade MM/AAAA · X%»; nel Patrimonio il riquadro **Titoli a scadenza** mostra quelli dei prossimi 12 mesi e il **rendimento medio** (ponderato sul valore).",
        "Con il conto di rimborso, il Cash Flow del mese di scadenza **prevede** un disinvestimento pari all'ultimo valore; anche la previsione del saldo prima dello stipendio lo conta. Quando il rimborso arriva registralo con **Vendi** (vendita totale) su quel conto.",
      ] },
      { id: 'estinzione', titolo: 'Estinzione parziale del mutuo', righe: [
        'Nella scheda del mutuo (Patrimonio → il debito) tocca **Registra un rimborso anticipato**: importo, data e conto da cui esce.',
        "Scegli **Riduce la rata** (la durata resta uguale e la rata si ricalcola sul debito rimasto) oppure **Riduce la durata** (la rata resta uguale e il mutuo finisce prima). Vedi subito la nuova rata o la nuova data di fine.",
        "Non registrarlo come spesa «Mutuo»: è tutto capitale. **Non è una spesa** e non pesa sul Bilancio né sul budget; nel Cash Flow va nella voce **Estinzioni anticipate**.",
        "Il patrimonio netto non cambia il giorno del rimborso: la liquidità scende e il debito scende dello stesso importo (cresce l'immobiliare netto). Da lì in poi paghi meno interessi.",
        "Se c'è la spesa ricorrente della rata, l'app può aggiornarla alla nuova rata; le rate successive vengono riconosciute e divise in capitale e interessi.",
      ] },
      { id: 'vincolato', titolo: 'Vincolato per i figli', righe: [
        "Le posizioni con **Vincolata per** (es. il nome di un figlio) stanno in una sezione a parte, con una sotto-sezione per figlio che si apre con un tocco: investimenti, previdenza e altro insieme.",
        'Non contano in «Quanto puoi usare» né nella quota di Famiglia del patrimonio personale.',
      ] },
      { id: 'debiti', titolo: 'Debiti e mutui', righe: [
        "Con il piano rate l'app calcola il residuo a oggi e divide ogni rata in capitale e interessi.",
        'La rata intera è una spesa; la quota capitale riduce il debito, quindi il patrimonio netto cala solo per gli interessi.',
      ], visibile: (c) => c.debiti },
    ],
  },
  {
    id: 'famiglia', titolo: 'Famiglia', visibile: (c) => c.famiglia, schede: [
      { id: 'crea', titolo: 'Creare e condividere', righe: [
        '**Altro → Famiglia:** nomi dei due componenti, poi conti e categorie della Famiglia.',
        "**Condividi il foglio** inserendo l'email Google dell'altro componente.",
      ], visibile: (c) => !c.famigliaCondivisa },
      { id: 'unisciti', titolo: 'Unirsi alla Famiglia', righe: [
        'Collega il tuo Drive → **Unisciti alla Famiglia condivisa con te** → scegli il foglio «Bilancio — Famiglia» → indica chi sei.',
      ], visibile: (c) => c.famigliaCondivisa },
      { id: 'automatico', titolo: 'Cosa entra da solo', righe: [
        'Le tue spese comuni («Anticipato da…») e i giroconti con causale Contributo Famiglia; i bonifici di conguaglio tra voi.',
      ] },
      { id: 'saldo', titolo: 'Saldo tra voi', righe: [
        "Le spese di Famiglia anticipate da ciascuno si dividono secondo le quote (di base 50/50, si cambiano in **Altro → Famiglia**): chi ha pagato più della sua quota ha un credito verso l'altro, come in Tricount.",
        'Lo specchio **Saldo tra voi** è in Home (Personale e Famiglia) e in Patrimonio → Conti: toccalo per aprire Regola i conti.',
        'In **Regola i conti** vedi quanto ha pagato ciascuno, la sua quota e chi deve quanto all\'altro. La differenza resta aperta e si aggiorna con le spese successive.',
        "Quando supera la soglia (di base 500 €) compare in **Da fare**. **Chiudi con un bonifico** propone l'importo che vi riporta in pari; chi lo registra lo segna anche sul suo conto, l'altro lo trova in Da fare (**Registra sul mio conto**).",
        "Nel Bilancio personale le spese anticipate contano come contributo alla Famiglia; il bonifico di conguaglio aumenta il contributo di chi paga e riduce quello di chi riceve.",
        'Il registro delle spese di Famiglia (categorie, budget, storico) non cambia.',
      ] },
      { id: 'bonifico', titolo: 'Bonifico a un componente', righe: [
        'Nella Famiglia: **+** → **Giroconto**, «Da» il conto della Famiglia, «A» → **Conto personale di…** e scegli chi lo riceve. Al contrario, «Da» → **Conto personale di…** registra un suo **contributo** alla Famiglia.',
        '**Restituzione contributo**: soldi che tornano a uno di voi; riducono i suoi contributi alla Famiglia.',
        '**Rimborso spese anticipate**: la Famiglia rimborsa spese comuni pagate da uno di voi; cala il suo credito nel **Saldo tra voi**.',
        'Se il conto personale è il tuo, scegli quale e il movimento entra anche nella tua contabilità personale; se è dell\'altro componente, lo troverà in **Da fare**.',
        'Puoi fare lo stesso dal Personale (scegliendo un conto della Famiglia), nelle spese ricorrenti e nell\'import dell\'estratto conto.',
      ], visibile: (c) => c.famiglia },
      { id: 'regola', titolo: 'Rimborso e abbuono', righe: [
        "In alternativa al saldo tra voi, per un componente: **Rimborsa** (la Famiglia restituisce i soldi dal conto comune) oppure **Abbuona** (le spese restano un suo contributo). In entrambi i casi escono dal saldo tra voi.",
      ] },
      { id: 'doppioni', titolo: 'Possibili doppioni', righe: [
        'Spese con stesso importo entro 7 giorni (es. una bolletta registrata da entrambi).',
        "Elimina quella in più o tocca **Non sono doppioni**. Una spesa anticipata dall'altro componente si elimina dal suo telefono.",
      ] },
      { id: 'export', titolo: 'Copia mensile', righe: [
        "La copia Excel mensile della Famiglia la salva solo il telefono di chi l'ha creata.",
      ], visibile: (c) => !c.famigliaCondivisa },
    ],
  },
  {
    id: 'report', titolo: 'Report', schede: [
      { id: 'report', titolo: 'I grafici', righe: [
        "Solo grafici, dall'icona in alto a destra.",
        '**Anno:** con le frecce scegli l\'anno (a gennaio e febbraio si apre sull\'anno appena chiuso). In alto il **riepilogo** (entrate, spese, contributi, risparmio e tasso, media spese al mese), poi le spese mese per mese con la linea del budget e il risparmio accumulato.',
        "**Storico:** l'andamento negli anni. **Patrimonio:** la composizione per classe.",
      ] },
    ],
  },
  {
    id: 'altro', titolo: 'Altro', schede: [
      { id: 'conti', titolo: 'Conti e carte', righe: [
        'Nome, tipo (conto corrente operativo, conto deposito, carta, contanti, temporaneo), saldo iniziale e data.',
        "Per le carte: **giorno di chiusura**, **giorno di addebito** e **conto di addebito**: l'app prevede l'addebito e lo mostra in Da fare.",
      ] },
      { id: 'categorie', titolo: 'Categorie', righe: [
        'Macro e sottocategorie di spesa ed entrata; si rinominano, si disattivano (restano nello storico) o si aggiungono.',
      ] },
      { id: 'notifiche', titolo: 'Notifiche sul telefono', righe: [
        "Arrivano con l'app **ntfy**: in **Altro → Impostazioni → Notifiche** scrivi lo stesso argomento dello script delle email e prova con «Manda una notifica di prova».",
        "**Dall'app, subito dopo un movimento:** se il conto scelto rischia di scendere sotto la soglia **prima del prossimo stipendio** (contando addebiti delle carte e ricorrenti in arrivo), e se una spesa fa **superare il budget** del mese.",
        "**Dallo script, ogni ora anche ad app chiusa:** nuove spese dalle email, spese ricorrenti da confermare arrivate a scadenza, addebiti delle carte da registrare, bonifici dalla Famiglia o di conguaglio da registrare, possibili doppioni nelle spese di Famiglia.",
        'Ogni avviso arriva una volta sola; il saldo torna ad avvisarti se peggiora ancora di oltre 50 €.',
      ] },
      { id: 'ricorrenti', titolo: 'Spese ricorrenti', righe: [
        'Mutuo, abbonamenti, asilo… con frequenza e prima scadenza.',
        '**Automatica** = il movimento si crea da solo; altrimenti arriva in Da fare da confermare.',
      ] },
      { id: 'nota', titolo: 'Nota integrativa', righe: [
        'I tuoi criteri e appunti, anche collegati a un movimento o a un mese. Le Istruzioni spiegano l\'app; la Nota è per le tue regole.',
      ] },
      { id: 'impostazioni', titolo: 'Impostazioni', righe: [
        "**Giorno di inizio periodo:** il giorno dell'accredito dello stipendio; il mese dell'app parte da lì.",
        "Obiettivo di risparmio, cifre nascoste all'apertura, PIN e biometria.",
      ] },
      { id: 'dati', titolo: 'Dati', righe: [
        'Esporta tutto in Excel, importa un file di avvio, carica dati di esempio, cancella tutto.',
      ] },
    ],
  },
];

/** Schermata (titolo della testata) → capitolo delle istruzioni. */
export const INFO_PER_TITOLO: Record<string, string> = {
  Movimenti: 'movimenti', Bilancio: 'bilancio', 'Budget e Cash Flow': 'budget', Patrimonio: 'patrimonio', Report: 'report',
  Altro: 'altro', 'Spese dalle email': 'email', 'Possibili doppioni': 'famiglia/doppioni', 'Spese ricorrenti': 'altro/ricorrenti',
  Categorie: 'altro/categorie', 'Google Drive': 'primi/drive', 'Nota integrativa': 'altro/nota', 'Conti e carte': 'altro/conti',
  Budget: 'budget/definizione', Impostazioni: 'altro/impostazioni', Dati: 'altro/dati', 'Aggiorna da file': 'patrimonio/aggiorna',
  Famiglia: 'famiglia', 'Regola i conti': 'famiglia/regola', 'Importa dalla banca': 'banca', 'Importa movimenti': 'banca',
};

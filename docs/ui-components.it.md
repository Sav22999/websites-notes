## Button

Pulsante. Uno solo principale per schermata o finestra: gli altri sono secondari o di solo testo.

- `nf-button`: azione principale, `on-primary` su `primary`.
- `--secondary`: alternativa, `accent` su `tint`. `--plain`: azione minore, senza sfondo.
- `--danger`: conferma di una cancellazione. `--danger-soft`: apre la finestra che la chiederà.
- `--wide`: larghezza piena, solo su telefono e nel popup.
- Il testo è un verbo e dice cosa succede: "Esporta", non "OK". I tre puntini indicano che si apre un'altra finestra.
- Durante l'attesa il pulsante si disattiva e dice cosa sta facendo: "Accesso in corso…".
- Altezza `control-compact` con il mouse, `control-touch` con il dito. Angoli sempre `radius`.

## IconButton

Pulsante con sola icona. Serve per azioni note e ripetute: chiudi, indietro, altre azioni, elimina.

- Ha sempre un nome in `aria-label` e in `title`, uguale alla voce di menu corrispondente.
- È quadrato: mai più stretto che alto. Lato `icon-compact` con il mouse, `icon-touch` con il dito.
- `--filled` quando sta da solo su `background`; senza sfondo dentro barre e finestre.
- Se l'azione non è ovvia, usa un pulsante con il testo.
- Può mostrare un numero accanto all'icona, per esempio i filtri attivi. In quel caso è `primary`.

## ScopeSwitch

Selettore Globale, Dominio, Pagina. Dice dove compare la nota ed è il gesto più riconoscibile di Notefox.

- Ordine e parole fissi: Globale, Dominio, Pagina. Negli elenchi si aggiunge "Tutte" all'inizio.
- La voce scelta è `on-primary` su `primary`, in grassetto.
- Nessun punto per segnalare che c'è già una nota.
- Lo stesso stile vale per ogni scelta breve, per esempio Note e Archivio: da due a quattro voci.

## Toggle

Interruttore. Accende o spegne un'impostazione, con effetto immediato e senza pulsante Salva.

- 52 × 30 px ovunque. Sta a destra, dentro una riga di impostazioni alta almeno `icon-touch`, e si preme tutta la riga.
- Acceso `primary`, spento `off`. La posizione del pallino cambia sempre insieme al colore.
- `role="switch"` con `aria-checked`. Per una scelta tra più voci usa `ChoiceList`.

## Field

Campo da compilare, con nome sopra e aiuto sotto.

- Il nome resta sempre visibile: il testo segnaposto non lo sostituisce.
- L'errore sta sotto il campo, con icona e una frase che dice cosa fare. Bordo `danger`.
- Sfondo `section`. Su un riquadro già `section` il campo diventa `background`.
- Altezza `control-compact` o `control-touch`, angoli `radius`.
- Imposta `type` e `autocomplete`, così il telefono propone la tastiera e la password giuste.

## SearchBar

Ricerca, sempre in cima a un elenco, con il filtro accanto.

- Cerca nel titolo e nel testo delle note. Le parole trovate si evidenziano in giallo `sticky-yellow`, diverso dall'evidenziatore delle note.
- Con un filtro attivo il pulsante diventa `primary` e dice quanti filtri ci sono.
- Senza risultati mostra uno stato vuoto con "Cancella la ricerca".

## ChoiceList

Scelta tra due o più possibilità, ognuna spiegata in una riga.

- La scelta consigliata è già selezionata e sta per prima.
- Si preme tutta la scheda. La selezionata ha il bordo `primary` e il pallino pieno.
- Usala nelle finestre di esportazione, importazione e nelle due versioni di una nota.

## NoteCard

Scheda della nota negli elenchi. È uguale in app, addon e sito: cambiano solo le misure.

- Ordine fisso: titolo, due righe di testo, dove compare, etichette e data.
- Il titolo è arancione (`accent`), il testo è scuro (`text`) in Merienda. Nel tema scuro il testo è chiaro.
- Il colore della nota è una fascia larga 10 px, staccata 8 px dai bordi. Senza colore la fascia non c'è.
- La scheda si stacca dallo sfondo: `section` su `background`, `background` dentro un riquadro `section`.
- La selezionata è `selected`.
- Nel popup dell'addon il colore della nota resta una barra in fondo, alta 15 px.

## NoteText

Nota aperta: titolo arancione, testo scuro, in Merienda.

- Titolo in `title`, testo in `text`, collegamenti in `accent` e sottolineati.
- Il carattere si cambia nelle impostazioni e vale per titolo, testo e anteprime. L'interfaccia resta in Open Sans.
- L'evidenziatore è `highlight`. I colori del testo sono in `TextColor`.

## FormatBar

Barra di formattazione: gruppi arancioni con icone chiare, come nell'addon di oggi.

- Ordine: Annulla e Ripeti; Grassetto, Corsivo, Sottolineato, Barrato e Colore del testo; Evidenzia ed elenchi; Collegamento; Altri formati.
- "Altri formati" (tre puntini, sempre ultimo) contiene, in quest'ordine: Intestazione, Elenco numerato, Blocco di codice, Controllo ortografico, Cancella formattazione. In una finestra stretta ci passa per primo Collegamento.
- Lo screenshot sta nella barra solo se c'è spazio; altrimenti nella parte alta della nota. Sul sito non c'è, perché una pagina web non può farlo.
- Ogni pulsante è largo almeno quanto è alto: `item-compact` con il mouse, `item-touch` con il dito.
- Il comando attivo si inverte: `accent` su `on-primary`.
- Se non c'è spazio, altre voci passano in "Altri formati": Collegamento, Screenshot, Elenco numerato, Elenco puntato. Mai rimpicciolire i pulsanti. Se non basta ancora, la barra scorre di lato.
- Ogni pulsante si può togliere dalle impostazioni ("Pulsanti da mostrare", `NfFormatChoice`): Annulla e Ripeti insieme, i quattro stili insieme, gli altri uno per uno. Di base ci sono tutti. Se "Altri formati" resta vuoto sparisce, e senza pulsanti sparisce la barra. La scelta è del dispositivo, non dell'account.
- La barra sta sotto il testo della nota. Sul telefono sta sopra la tastiera, e Annulla e Ripeti passano in alto.

## TextColor

Colore del testo: cinque colori più "Scuro", che toglie il colore. Uguali su tutti i dispositivi.

- Si apre dal pulsante "A" della barra di formattazione. La barretta sotto la A mostra il colore in uso.
- Ogni voce ha una A colorata e il nome: il colore non è mai l'unico indizio.
- Nel tema scuro "Scuro" si chiama "Chiaro" e ogni colore passa alla sua tinta chiara.
- Nella nota si salva il nome del colore, non la tinta, così ogni tema usa quella leggibile.

## Tag

Etichetta, cartella o colore di una nota, a forma di pillola.

- Colore, cartella ed etichette stanno sulla stessa riga, in quest'ordine. In fondo "Etichetta" per aggiungerne una.
- Nelle schede è solo da leggere (`nf-tag--read`), alta 22 px; altrove si preme.
- Il colore della nota ha sempre anche il nome.
- Nei filtri si sceglie premendo: quella scelta è `on-primary` su `primary`, in grassetto da 14 px (15 px con il dito) e con la spunta al posto dell'icona. Usa `aria-pressed`.
- È l'unico elemento con gli angoli `radius-pill`.

## NoteColor

Colori delle note: i 27 dell'addon, puri e uguali nei due temi.

- Sono dati, non decorazione: non schiarirli e non adattarli al tema, altrimenti la nota cambia colore tra un dispositivo e l'altro.
- Il bordo interno `swatch-edge` rende visibili anche bianco, neve e giallo.
- Accanto al pallino c'è sempre il nome. "Nessun colore" toglie la fascia.
- In italiano `purple` è "Viola" e `violet` è "Violetto": oggi l'addon li chiama entrambi "Viola".

## StickyNote

Nota adesiva sulla pagina web o sulla scrivania: barra colorata sempre visibile, foglio dello stesso colore, testo scuro.

- La barra è alta 36 px e contiene titolo e comandi: Sempre in primo piano, Apri in Notefox, Riduci, Chiudi. Se la nota è stretta resta solo Chiudi.
- Ogni foglio ha la sua barra: giallo con arancione, azzurro con azzurro forte, e così via. Sono i sei temi dell'addon e non cambiano con il tema del dispositivo.
- In basso, sulla nota attiva, ci sono l'opacità e i sei colori. L'opacità agisce su tutta la nota.
- Testo in Merienda da 14 px. I colori del testo usano le tinte del tema chiaro, sul foglio nero quelle del tema scuro.
- Con il dito la barra è alta 44 px e così ogni comando.
- Nelle pagine web i valori comuni vanno dichiarati sul contenitore della nota, non su `:root`, per non toccare il sito.

## StickyTab

Linguetta della nota adesiva ridotta, attaccata al bordo dello schermo. Si preme per riaprire la nota.

- Sulla scrivania mostra icona e nome, su arancione pieno, alta 42 px.
- Su un sito mostra solo l'icona, per coprire meno la pagina. A riposo l'arancione è un po' trasparente (`sticky-tab-rest`); con il mouse sopra o con la tastiera diventa pieno.
- Il colore della nota è una fascia di 16 px a tutta altezza, mai trasparente. Una linea di 2 px in `on-sticky-tab` la stacca dalla linguetta, così si riconoscono anche arancione, corallo, salmone e rosso. Senza colore la fascia non c'è.
- Il nome accessibile dice sempre quale nota si riapre.

## Dialog

Finestra. Una sola forma per esportare, importare, accedere, confermare ed eliminare.

- Titolo in `accent`: una domanda se c'è da decidere, altrimenti il nome dell'azione. Poi una o due righe: cosa succede e cosa non cambia.
- X in alto a destra. Freccia indietro a sinistra solo nelle finestre a più passi.
- Pulsanti in basso: azione secondaria a sinistra, poi Annulla e azione principale a destra. Sul telefono sono impilati, con la principale in alto.
- Rosso solo se si cancella. In quel caso accanto c'è "Archivia".
- Angoli `radius`, bordo interno `space-24`, larghezza massima 440, 520 o 780 px.
- Esc e la X chiudono senza perdere dati. Il fuoco resta nella finestra e poi torna al pulsante di partenza.
- Non usare le finestre di sistema del browser (`alert`, `confirm`, `prompt`).

## Notice

Avviso dentro la pagina, in quattro tipi: conferma, informazione, attenzione, errore.

- Ogni tipo ha colore, icona e un titolo che si capisce da solo.
- Il titolo dice cosa è successo, la riga sotto cosa fare. Niente codici di errore senza spiegazione.
- Un solo pulsante, se serve: "Riprova", "Accedi".
- Non parla di operazioni riuscite se non sono verificate: "Sincronizzato" compare solo a sincronizzazione finita.

## EmptyState

Stato vuoto: dice cosa ci sarà e come cominciare.

- Icona da 56 px, titolo in `accent`, una o due righe, al massimo due pulsanti.
- Vale per elenco vuoto, ricerca senza risultati, archivio, cartella e prima apertura.

## Progress

Avanzamento di un'operazione che dura più di un paio di secondi: primo scaricamento, importazione, esportazione.

- Mostra sempre quanti elementi sono pronti e quanti in tutto.
- Se si può continuare a usare l'app, il pulsante lo permette da subito.
- Alla fine resta il risultato: "31 note scaricate".

## SettingsGroup

Gruppo di impostazioni: titolo e righe in un riquadro.

- Riga: icona, nome, spiegazione se serve, valore attuale, poi freccia o interruttore.
- La stessa impostazione ha lo stesso nome, la stessa icona e la stessa spiegazione in ogni prodotto.
- Le modifiche si salvano da sole.
- La riga dell'account mostra nome utente ed email, senza immagine: l'account Notefox non ne ha.
- La singola riga è `NfSettingRow`: con interruttore, con freccia, con valore, oppure rossa se cancella.

## ConnectedDevices

Dispositivi connessi all'account. Si chiama così ovunque, e il pulsante è sempre "Disconnetti".

- La prima riga è il dispositivo in uso: "Questo computer", "Questo iPhone", "Questo browser".
- Le altre sono "Altro accesso", con data e IP: oggi il server non conosce il nome del dispositivo. Non inventarlo.
- "Disconnetti" chiede conferma e dice che le note restano nell'account.

## SignIn

Accesso, uguale in app, addon, Safari e sito.

- Ordine: Continua con SavAccount, poi email e password, Accedi, Registrati.
- L'account è facoltativo. Dove serve, sotto c'è "Più tardi" e la frase "Senza account le note restano su questo dispositivo".
- Dopo la password si chiede il codice inviato via email, nella stessa finestra.
- Se il dispositivo ha già delle note, spiega che si uniscono a quelle dell'account. Al primo avvio non dirlo.
- Il marchio SavAccount si usa com'è, senza cambiarne i colori.

## Navigation

Le quattro sezioni di Notefox, sempre in quest'ordine: Tutte le note, Siti, Cartelle, Impostazioni.

- Parole e icone sono le stesse ovunque. Le note globali stanno in cima a Siti.
- La forma segue il dispositivo: barra laterale su computer, iPad e note sul web; barra in basso su telefono; barra verticale stretta su tablet Android. È l'unica differenza ammessa di forma.
- "Nuova nota" è sempre il pulsante principale della schermata.
- Nella barra laterale la sezione aperta è `nav-current`; nella barra in basso `selected`.

## Popover e Menu

Riquadro che si apre da un pulsante: filtri, colori, "Altri formati", "Altre azioni".

- Sfondo `background`, angoli `radius`, ombra. Si apre sotto il pulsante, o sopra se sotto non c'è spazio.
- Esc, un clic fuori e la scelta di una voce lo chiudono. Il fuoco torna al pulsante.
- Nel menu ogni voce ha icona e nome; la voce attiva ha la spunta. "Elimina" è rossa, sempre ultima e separata da una linea.
- Con la tastiera si scorre con le frecce.

## LinkDialog

Finestra per aggiungere, cambiare o togliere un collegamento. È un `Dialog` da 440 px con un solo campo.

- "Togli" c'è solo se il collegamento esiste già.
- Senza `https://` si aggiunge da solo. Gli indirizzi che non sono pagine, email o telefono non si accettano.

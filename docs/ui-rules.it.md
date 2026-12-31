Notefox prende appunti sui siti. Questo è l'elenco definitivo per la versione 6.0, uguale per tutti i prodotti. App per iPhone, iPad, Android, Mac, Windows e Linux, addon del browser, estensione Safari e sito usano questi colori, queste parole e questi componenti. Un componente cambia misura da un dispositivo all'altro, non aspetto.

## Come si usa

- Prima di disegnare o scrivere un elemento, cerca qui il componente. Se c'è, usalo com'è.
- Usa i nomi dei colori e delle misure, mai i valori scritti a mano.
- Le classi `nf-…` di `components/bundle.css` funzionano nelle app Vue, nell'addon e nelle pagine del sito. Metti `nf` sul contenitore; aggiungi `data-density="touch"` su telefono e tablet.
- Il tema si sceglie con `data-theme="light"` o `data-theme="dark"`.
- Se manca un componente, aggiungilo qui prima di usarlo in un solo prodotto.

## Colori

- L'arancione dice "qui si può agire" o "questo è un titolo". Il testo delle note resta `text`: scuro nel tema chiaro, chiaro nel tema scuro.
- Titolo della nota sempre arancione: `title` nella nota aperta, `accent` nelle schede e in ogni testo sotto i 19 px.
- `primary` riempie il pulsante principale e la voce scelta. Una schermata ha un solo pulsante principale.
- `danger` compare solo se si cancella qualcosa o c'è un errore.
- Il testo evidenziato resta sempre in `text`, anche se la parola ha un colore: i colori sull'evidenziatore si leggono male.
- I 27 colori delle note sono dati dell'utente: non cambiano mai tinta. Vedi `NoteColor`.
- Chiaro e Scuro sono i temi di partenza. Gli altri temi dell'addon, per esempio Blu chiaro e Lavanda chiaro, danno valori diversi agli stessi nomi: componenti, misure e parole non cambiano.

## Caratteri

- Open Sans (`ui`) per tutta l'interfaccia, Merienda (`note`) per titolo, testo e anteprime delle note, Source Code Pro (`mono`) per il codice.
- Nelle schede il titolo della nota è in Open Sans, per leggerlo in fretta.
- Mai sotto `caption` (12 px con il mouse) o `touch-caption` (13 px con il dito).

## Forme e misure

- Angoli `radius` per tutto ciò che sta per conto suo, `radius-inner` per ciò che sta dentro, `radius-pill` solo per le etichette. Vale anche per i pulsanti di telefono e tablet.
- Con il mouse i comandi sono alti `control-compact`, con il dito `control-touch`. Niente che si tocca è più piccolo di `icon-touch`.
- Nessuna ombra sulle schede: si staccano con il colore dello sfondo. `shadow-popover` e `shadow-dialog` solo per ciò che sta sopra il resto.

## Parole

Si usano queste, uguali in ogni prodotto:

| Si scrive | Non si scrive |
| --- | --- |
| Tutte le note, Siti, Cartelle, Impostazioni | Home, Domini, Raccolte, Opzioni |
| Globale, Dominio, Pagina | Ovunque, Sito, Indirizzo |
| Etichette, Colore, Cartella | Tag, Categoria |
| Dispositivi connessi, Disconnetti | Sessioni attive, Revoca |
| Sincronizza ora, Sincronizzato | Sync, Aggiorna |
| Archivia, Elimina | Rimuovi, Cancella |
| Nota adesiva, Screenshot | Sticky, Cattura |

- Si dà del tu. Frasi brevi, prima il risultato e poi la spiegazione: "Le note restano su questo iPhone."
- I pulsanti sono verbi. Maiuscola solo all'inizio. Niente emoji.
- Si dice solo ciò che è successo davvero: "Sincronizzato" compare a sincronizzazione finita.
- La cronologia delle sincronizzazioni compare solo negli account che ce l'hanno attiva.

## Icone e logo

- Le icone sono quelle dell'addon, piene, più poche icone a linea con tratto 2.2 e punte tonde. Sono nel gruppo Icone.
- Nel codice prendono il colore del testo (`currentColor`). Da sole hanno sempre un nome accessibile.
- Il logo si usa solo nelle versioni del gruppo Loghi, senza cambiarne colori, proporzioni o effetti.
- L'account Notefox non ha un'immagine: si mostrano nome utente ed email.

## Accessibilità

- Il testo ha un contrasto di almeno 4,5 a 1. Fanno eccezione i testi grandi in `title` e quelli in `on-primary`, a 3 a 1 nel tema chiaro.
- Il contorno della tastiera è pieno, 3 px, in `accent`, staccato di 2 px.
- Il colore non è mai l'unico indizio: c'è sempre una parola o un'icona.
- Se il dispositivo chiede meno movimento, niente animazioni.

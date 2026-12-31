/** Sample notes for the browser preview and the tests: never the notes of a person. */
import { formatSnapshotDate, type Note, type Websites } from "@notefox/core";

const ago = (days: number, hour: number, minute: number, now: Date) => {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, hour, minute);
  return formatSnapshotDate(date > now ? now : date);
};

function image(kind: "grid" | "page"): string {
  const canvas = document.createElement("canvas");
  canvas.width = 480;
  canvas.height = 300;
  const context = canvas.getContext("2d");
  if (!context) return "";
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, 480, 300);
  for (let index = 0; index < 6; index++) {
    context.fillStyle = kind === "grid" ? ["#7fb7b5", "#b5d6d4", "#d8eae9"][(index * 2) % 3] : index === 3 ? "#ff6200" : "#b7c0cb";
    if (kind === "grid") context.fillRect(30 + (index % 3) * 145, 30 + Math.floor(index / 3) * 125, 130, 110);
    else context.fillRect(30, 30 + index * 42, [260, 400, 330, 180, 370, 300][index], 18);
  }
  return canvas.toDataURL("image/webp", 0.8);
}

export function createDemo(now = new Date()): Record<string, string> {
  const websites: Websites = {};
  const archive: Websites = {};
  let last = 0;
  const add = (target: Websites, url: string, note: Note) => {
    const type = url === "**global" ? 0 : /^https?:\/\/[^/]+$/.test(url) ? 1 : 2;
    const entry = (target[url] ??= { type, domain: type === 2 ? url.split("/").slice(0, 3).join("/") : "", "all-notes": [] });
    entry["all-notes"]!.push({ "note-id": `demo-note-${++last}`, "tags-text": [], "tag-folder": "", "tag-colour": "none", sticky: false, minimized: false, ...note });
  };
  const grid = "https://developer.mozilla.org/it/docs/Web/CSS/CSS_grid_layout";
  add(websites, grid, {
    title: "Griglia CSS: esempi da riusare", "tag-colour": "teal", "tag-folder": "Lavoro", "tags-text": ["css", "layout"], "last-update": ago(0, 21, 14, now),
    notes: 'Per la pagina dei progetti uso <code>auto-fit</code> con una larghezza minima: le schede vanno a capo <span data-text-color="red"><b>senza media query</b></span>.<br>'
      + "<code>.progetti {<br>  display: grid;<br>  gap: 24px;<br>  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));<br>}</code>"
      + "<h2>Da ricordare</h2><ul><li><code>gap</code> funziona anche con flexbox</li><li><mark>minmax(0, 1fr) evita che un testo lungo allarghi la colonna</mark></li>"
      + '<li><span data-text-color="blue">provare con 3, 4 e 7 schede</span></li></ul>',
    attachments: [
      { id: "demo-image-grid", created: ago(0, 20, 0, now), mime: "image/webp", w: 480, h: 300, kind: "area" },
      { id: "demo-image-page", created: ago(1, 20, 0, now), mime: "image/webp", w: 480, h: 300, kind: "visible" },
    ],
  });
  add(websites, "**global", {
    title: "Da fare questa settimana", "tag-colour": "yellow", "tags-text": ["promemoria"], "last-update": ago(0, 18, 2, now),
    notes: '<ul><li><s>rinnovare la tessera della biblioteca</s></li><li>chiamare l’idraulico</li><li><span data-text-color="red">mandare la fattura di dicembre</span></li></ul>',
  });
  add(websites, "https://www.trenitalia.com/it/offerte.html", {
    title: "Treni per Matera", "tag-colour": "orange", "tag-folder": "Viaggi", "tags-text": ["viaggi", "treni"], "last-update": ago(1, 22, 41, now),
    notes: "Andata venerdì 15 gennaio con quello delle 9:40, ritorno domenica sera. Chiedere a Marco se viene.",
  });
  add(websites, "https://www.giallozafferano.it/ricetta/focaccia-con-olive", {
    title: "Focaccia con le olive", "tag-colour": "salmon", "tag-folder": "Casa", "tags-text": ["ricette"], "last-update": ago(3, 13, 20, now),
    notes: '<b>Dimezzare il lievito</b> e lasciarla <span data-text-color="blue">in frigo tutta la notte</span>.<br><br>Per la teglia da 30 bastano:<ul><li>400 g di farina</li>'
      + '<li>280 g di acqua</li><li><span data-text-color="green">8 g di sale, olive a piacere</span></li></ul>',
  });
  add(websites, "https://developer.mozilla.org", {
    title: "MDN: come cercare", "tag-colour": "teal", "tag-folder": "Lavoro", "tags-text": ["css"], "last-update": ago(4, 10, 45, now),
    notes: "Guardare sempre prima la tabella di compatibilità in fondo alla pagina.",
  });
  add(websites, "https://developer.mozilla.org/it/docs/Web/CSS/order", {
    title: "Flexbox: ordine degli elementi", "tag-colour": "navy", "tag-folder": "Lavoro", "tags-text": ["css"], "last-update": ago(13, 11, 3, now),
    notes: "<code>order</code> cambia solo l’aspetto, non l’ordine di lettura: usarlo poco.",
  });
  add(websites, grid, {
    title: "Griglia delle schede, prova con 7 progetti", "tag-colour": "orange", "tag-folder": "Lavoro", "tags-text": ["css", "prove"], "last-update": ago(15, 17, 48, now),
    notes: "Con 7 schede l’ultima resta sola: provare la griglia con colonne da 220px.",
  });
  add(websites, "https://www.ikea.com/it/it/cat/cucine", {
    title: "Misure per la cucina", "tag-colour": "purple", "tag-folder": "Casa", "tags-text": ["casa"], "last-update": ago(9, 9, 12, now),
    notes: "Parete lunga 3,42 m, altezza 2,70 m. La finestra comincia a 1,10 m da terra.",
  });
  add(websites, "https://it.wikipedia.org/wiki/Matera", { "tag-folder": "Viaggi", "last-update": ago(17, 21, 30, now), notes: "I Sassi si visitano meglio la mattina presto." });
  add(websites, "https://github.com", { title: "Scorciatoie", "tags-text": ["lavoro"], "last-update": ago(20, 15, 5, now), notes: "Premere <code>t</code> per cercare un file, <code>.</code> per aprire l’editor." });
  for (let index = 1; index <= 8; index++) {
    add(websites, `https://www.treccani.it/vocabolario/parola-${index}`, {
      title: `Parola del giorno ${index}`, "tag-folder": "Scuola", "tag-colour": index % 2 ? "plum" : "none", "last-update": ago(25 + index, 8, index, now),
      notes: "Cercare l’origine della parola e scrivere una frase di esempio.",
    });
  }
  add(archive, "https://www.ibs.it/libri", { title: "Regali di compleanno", "tag-colour": "red", "last-update": ago(60, 19, 0, now), notes: "Il libro di fotografie, in edizione rilegata." });

  const treni = websites["https://www.trenitalia.com/it/offerte.html"]["all-notes"]![0];
  const versions = [{
    url: "https://www.trenitalia.com/it/offerte.html", id: treni["note-id"], at: ago(0, 9, 0, now), reason: "conflict", origin: "this-device",
    note: { ...treni, "tags-text": ["viaggi"], "last-update": ago(1, 22, 37, now), notes: "Andata venerdì 15 gennaio con quello delle 8:10, ritorno domenica sera. Chiedere a Marco se viene.<br>Prenotare i posti vicini al finestrino." },
  }];
  return {
    "notes:websites": JSON.stringify(websites), "notes:websites-archive": JSON.stringify(archive), "notes:versions": JSON.stringify(versions),
    "notes:labels-registry": JSON.stringify({ tags: ["css", "layout", "prove", "promemoria", "ricette", "viaggi"], folders: ["Casa", "Lavoro", "Scuola", "Viaggi"], changes: { tags: {}, folders: {} } }),
    "notes:last-update": JSON.stringify(ago(0, 21, 14, now)),
    "screenshot:demo-image-grid": image("grid"), "screenshot:demo-image-page": image("page"),
    screenshots: JSON.stringify({ images: { "demo-image-grid": { uploaded: true }, "demo-image-page": { uploaded: true } }, toDelete: [], isQuotaFull: false }),
    "app:settings": JSON.stringify({ welcomed: true, language: "it", theme: "light" }),
  };
}

"""Fake notes to work on the app and to take the pictures for the stores: python3 make-notes.py [it|en]
The dates are relative to now. The result is a normal backup file: Settings, Import."""
import base64, datetime, io, json, sys
from PIL import Image, ImageDraw

IT = sys.argv[1:] != ["en"]
NOW = datetime.datetime.now().replace(second=0, microsecond=0)

def at(days, hour, minute):
    date = (NOW - datetime.timedelta(days=days)).replace(hour=hour, minute=minute)
    return min(date, NOW - datetime.timedelta(minutes=3)).strftime("%Y-%m-%d %H:%M:%S")

def picture(kind):
    image = Image.new("RGB", (900, 620), "#ffffff")
    draw = ImageDraw.Draw(image)
    if kind == "list":
        for row in range(9):
            draw.rounded_rectangle((60, 50 + row * 62, 560 - (row % 3) * 60, 74 + row * 62), 10, "#bdb4ad")
            draw.rounded_rectangle((640, 50 + row * 62, 840 - (row % 2) * 40, 74 + row * 62), 10, "#5b4a3f")
    else:
        draw.rounded_rectangle((50, 40, 850, 400), 24, "#e2c28d")
        draw.ellipse((330, 100, 570, 340), "#f7e9c8")
        draw.ellipse((390, 150, 510, 280), "#ffb000")
        for row, width in enumerate((700, 780, 520)):
            draw.rounded_rectangle((50, 440 + row * 52, width, 464 + row * 52), 10, "#bdb4ad")
    out = io.BytesIO()
    image.save(out, "JPEG", quality=70)
    return "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode()

L = lambda it, en: it if IT else en
images, websites, archive, counter = {}, {}, {}, [0]

def shot(kind, page, anchor=False):
    counter[0] += 1
    id = "demo-shot-%04d" % counter[0]
    images[id] = picture(kind)
    item = {"id": id, "created": at(0, 9, 10), "mime": "image/jpeg", "w": 900, "h": 620, "page": page}
    return item | ({"anchor": {"selector": "main"}} if anchor else {})

def note(url, kind, title, html, when, color="none", folder="", tags=(), shots=(), into=websites):
    counter[0] += 1
    type_ = {"global": 0, "domain": 1, "page": 2}[kind]
    entry = into.setdefault(url, {"type": type_, "domain": "/".join(url.split("/")[:3]) if type_ == 2 else "", "all-notes": []})
    entry["last-update"] = max(when, entry.get("last-update", ""))
    entry["all-notes"].append({
        "id": "demo-note-%04d" % counter[0], "title": title, "notes": html, "last-update": when, "created": when, "tag-colour": color, "tag-folder": folder, "tags-text": list(tags),
        **({"attachments": list(shots)} if shots else {}),
    })

G, FOOD, HOME, WORK, TRIP = "**global", L("Ricette", "Recipes"), L("Casa", "Home"), L("Lavoro", "Work"), L("Viaggi", "Travel")
cook, redo, home, due, trip = L("cucina", "cooking"), L("da rifare", "to redo"), L("casa", "home"), L("scadenze", "deadlines"), L("viaggi", "travel")
recipe = "https://www.giallozafferano.it/ricette/carbonara"
note(recipe, "page", L("Carbonara: le mie modifiche", "Carbonara: my changes"), L(
    "<p><b>Per 4 persone</b>, dosi cambiate rispetto alla ricetta:</p><ul><li>guanciale <b><span data-text-color=\"red\">150 g</span></b> invece di 120</li><li>pecorino e parmigiano a metà</li><li>4 tuorli e 1 uovo intero</li></ul><p><mark>Spegnere il fuoco</mark> prima di versare le uova, poi mantecare con due cucchiai di acqua della pasta.</p><p>Per il pepe: <a href=\"https://www.giallozafferano.it/ricette/pepe\">come tostarlo in padella</a></p>",
    "<p><b>For 4 people</b>, with my own amounts:</p><ul><li>guanciale <b><span data-text-color=\"red\">150 g</span></b> instead of 120</li><li>half pecorino, half parmesan</li><li>4 yolks and 1 whole egg</li></ul><p><mark>Turn off the heat</mark> before adding the eggs, then stir in two spoons of pasta water.</p><p>For the pepper: <a href=\"https://www.giallozafferano.it/ricette/pepe\">how to toast it in a pan</a></p>"),
    at(0, 18, 42), "yellow", FOOD, (cook, redo), (shot("list", recipe, True), shot("photo", recipe)))
note("https://www.agenziaentrate.gov.it", "domain", L("Documenti per il 730", "Papers for the tax return"), L("<p>Fatture della caldaia, bonifici parlanti e ricevuta ENEA. Marta tiene gli originali nella cartellina blu.</p>", "<p>Boiler invoices, bank transfers and the ENEA receipt. Marta keeps the originals in the blue folder.</p>"), at(0, 9, 15), "red", HOME, (home, due))
note(G, "global", L("Misure del salotto", "Living room sizes"), L("<p>Parete 3,40 m. Divano al massimo 212 × 95 cm, la porta è larga 80.</p>", "<p>Wall 3.40 m. Sofa 212 × 95 cm at most, the door is 80 wide.</p>"), at(1, 21, 10), "green", HOME, (home,))
note("https://github.com/Sav22999/websites-notes/issues", "page", L("Segnalazioni da riprendere", "Issues to pick up"), L("<p>Screenshot che non si apre dopo il ripristino; ordine delle cartelle; testo tagliato in tedesco.</p>", "<p>Screenshot which does not open after a restore; order of the folders; German text cut off.</p>"), at(3, 11, 20), "blue", WORK, ("notefox",))
note("https://www.giallozafferano.it", "domain", L("Conversioni che uso sempre", "Conversions I always use"), L("<p>1 bicchiere = 200 ml. Forno ventilato: 20 °C in meno rispetto allo statico.</p>", "<p>1 glass = 200 ml. Fan oven: 20 °C less than a static one.</p>"), at(19, 17, 5), "none", FOOD, (cook,))
note("https://www.giallozafferano.it/ricette/tiramisu", "page", L("Tiramisù per 12", "Tiramisù for 12"), L("<p>Dosi per 8 moltiplicate per 1,5: mascarpone 750 g, 9 uova, caffè poco zuccherato.</p>", "<p>Amounts for 8 times 1.5: 750 g of mascarpone, 9 eggs, coffee with little sugar.</p>"), at(7, 20, 30), "yellow", FOOD, (cook, L("feste", "parties")))
note("https://www.giallozafferano.it/ricette/focaccia-genovese", "page", L("Focaccia: seconda prova", "Focaccia: second try"), L("<p>Farina 0, idratazione al 70%. Lasciarla in teglia due ore, non una.</p>", "<p>Bread flour, 70% water. Two hours in the tin, not one.</p>"), at(25, 19, 0), "orange", FOOD, (cook, redo))
note("https://www.visitlisboa.com/it/luoghi", "page", L("Tre giorni a Lisbona", "Three days in Lisbon"), L("<ol><li>Alfama e il castello</li><li>Belém la mattina presto</li><li>Sintra in treno da Rossio</li></ol>", "<ol><li>Alfama and the castle</li><li>Belém early in the morning</li><li>Sintra by train from Rossio</li></ol>"), at(4, 22, 15), "turquoise", TRIP, (trip,))
note("https://www.visitlisboa.com/it/trasporti", "page", L("Tessera dei trasporti", "Travel card"), L("<p>Si compra in ogni stazione della metro. Vale anche per il tram 28 e per l'ascensore.</p>", "<p>Sold in every metro station. It also works on tram 28 and on the lift.</p>"), at(5, 8, 40), "turquoise", TRIP, (trip,))
note("https://www.visitlisboa.com", "domain", L("Cose da chiedere a Teresa", "Things to ask Teresa"), L("<p>Dove si mangia vicino a Graça, e se serve prenotare il miradouro.</p>", "<p>Where to eat near Graça, and whether the viewpoint needs a booking.</p>"), at(6, 12, 0), "turquoise", TRIP, (trip,))
note("https://developer.mozilla.org/en-US/docs/Web/CSS/grid-template-columns", "page", "minmax(0, 1fr)", L("<p>Con <code>1fr</code> da solo la colonna non scende sotto il contenuto. Con <code>minmax(0, 1fr)</code> il testo lungo va a capo.</p>", "<p>With <code>1fr</code> alone the column is never narrower than its content. With <code>minmax(0, 1fr)</code> long text wraps.</p>"), at(8, 15, 30), "blue", WORK, ("css",))
note("https://developer.mozilla.org/en-US/docs/Web/CSS/:has", "page", L("Dove usare :has()", "Where to use :has()"), L("<p>Per il campo con un errore, senza aggiungere una classe con JavaScript.</p>", "<p>For a field with an error, without adding a class with JavaScript.</p>"), at(9, 10, 0), "blue", WORK, ("css",))
note("https://github.com", "domain", L("Etichette che uso", "Labels I use"), "<p>bug, idea, " + L("traduzioni", "translations") + "</p>", at(12, 9, 0), "blue", WORK, ("notefox",))
note("https://github.com/Sav22999/websites-notes/pulls", "page", L("Prima di unire", "Before merging"), L("<ul><li>provare su Firefox e Chrome</li><li>guardare i testi in italiano</li><li>aggiornare le novità</li></ul>", "<ul><li>try Firefox and Chrome</li><li>check the Italian texts</li><li>update the changelog</li></ul>"), at(13, 16, 45), "blue", WORK, ("notefox",))
note("https://it.wikipedia.org/wiki/Fermentazione", "page", L("Lievito madre", "Sourdough"), L("<p>Rinfresco ogni 5 giorni in frigo, 1:1:0,5. Se sa di aceto, due rinfreschi di fila.</p>", "<p>Feed every 5 days in the fridge, 1:1:0.5. If it smells of vinegar, feed it twice in a row.</p>"), at(16, 18, 20), "green", FOOD, (cook,))
note("https://it.wikipedia.org/wiki/Porto_(Portogallo)", "page", L("Porto, se resta un giorno", "Porto, if one day is left"), L("<p>Tre ore di treno da Lisbona. Vedere Ribeira e la stazione di São Bento.</p>", "<p>Three hours by train from Lisbon. See Ribeira and São Bento station.</p>"), at(17, 21, 0), "gray", TRIP, (trip,))
note(G, "global", L("Codici Wi-Fi degli ospiti", "Guest Wi-Fi"), L("<p>Rete «Casa ospiti». Si cambia dal router ogni gennaio.</p>", "<p>Network “Home guests”. Change it on the router every January.</p>"), at(20, 13, 0), "none", HOME, (home,))
note(G, "global", L("Libri da finire", "Books to finish"), L("<ul><li>Lessico famigliare</li><li>Il barone rampante</li></ul>", "<ul><li>Family Lexicon</li><li>The Baron in the Trees</li></ul>"), at(28, 23, 0), "purple")
note("https://www.ikea.com/it/it/cat/divani", "page", L("Divano: due che ci stanno", "Sofa: two which fit"), L("<p>Quello da 208 cm e quello da 199. Chiedere il campione di tessuto grigio.</p>", "<p>The 208 cm one and the 199 cm one. Ask for the grey fabric sample.</p>"), at(2, 19, 25), "red", HOME, (home, L("acquisti", "shopping")))
note("https://www.trenitalia.com", "domain", L("Rimborso del 12 dicembre", "Refund of 12 December"), L("<p>Chiesto online, risposta entro 30 giorni.</p>", "<p>Asked online, answer within 30 days.</p>"), at(15, 8, 0), "red", "", (due,))
note("https://www.agenziaentrate.gov.it/portale/scadenze", "page", L("Scadenze di gennaio", "January deadlines"), L("<p><b>16</b>: ritenute. <b>31</b>: canone RAI, se cambia la casa.</p>", "<p><b>16</b>: withholding tax. <b>31</b>: TV licence, if the house changes.</p>"), at(10, 9, 30), "red", HOME, (due,))
note("https://example.com/notefox/prova", "page", "", L("<p>Senza titolo: chiamare il tecnico giovedì dopo le 17.</p>", "<p>No title: call the technician on Thursday after 5 pm.</p>"), at(22, 17, 0))
note("https://www.meteo.it", "domain", L("Gita del 6 gennaio", "Trip on 6 January"), L("<p>Se piove, si va al museo della seta.</p>", "<p>If it rains, we go to the silk museum.</p>"), at(1, 8, 5), "orange", TRIP, (trip,))
note("https://www.giallozafferano.it/ricette/panettone", "page", L("Panettone 2025", "Panettone 2025"), L("<p>Troppo cotto sotto. Quest'anno comprato.</p>", "<p>Overbaked at the bottom. Bought this year.</p>"), at(330, 10, 0), "yellow", FOOD, (cook,), into=archive)
note("https://www.subito.it/bici", "page", L("Bici venduta", "Bike sold"), L("<p>Venduta a novembre.</p>", "<p>Sold in November.</p>"), at(45, 10, 0), "none", HOME, into=archive)

stamp = at(0, 18, 42)
labels = {"tags": {}, "folders": {}}
json.dump({"notefox": {"version": "6.0.0", "demo": True}, "settings": {}, "websites": websites, "websites-archive": archive, "sticky-notes": {}, "storage": {}, "labels-registry": labels, "last-update": stamp, "attachments": images}, sys.stdout, ensure_ascii=False)

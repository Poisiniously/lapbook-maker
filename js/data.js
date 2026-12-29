// Static project data: templates, catalog groups, part counts, info texts and colors.
import { t, lang } from "./i18n.js?v=modules-52";
import { guidesEn } from "./i18n-en.js?v=modules-52";

// Star spikes / polygon corners per type: [min, max].
export const pointRanges = { star: [4, 12], hexagon: [3, 12] };

export const templates = {
  flap: { type: "flap", w: 190, h: 150, text: t("Hier öffnen"), secondary: t("Deine geheime Info steht hier."), bg: "#e7dafa", color: "#63517e" },
  foldstrip: { type: "foldstrip", w: 200, h: 320, text: t("Faltbuch"), secondary: t("Seite 1|Seite 2|Seite 3|Seite 4"), bg: "#e5dafa", color: "#5f4b87", dir: "vertical" },
  booklet: { type: "booklet", w: 155, h: 180, text: t("Mini-Buch"), secondary: t("Innenseite des Deckels|Seite 1|Seite 2|Seite 3"), bg: "#d9cdf2", color: "#5f4b87" },
  pocket: { type: "pocket", w: 190, h: 150, text: t("Wissens-Tasche"), secondary: t("Karte 1"), bg: "#e6dafa", color: "#62517f" },
  wheel: { type: "wheel", w: 200, h: 200, text: t("Drehen"), secondary: t("Thema 1|Thema 2|Thema 3|Thema 4"), bg: "#e7dcf8", color: "#7055a4" },
  note: { type: "note", w: 180, h: 120, text: t("Schreibe hier deine Notiz."), secondary: "", bg: "#fff3cf", color: "#725a32" },
  circle: { type: "circle", w: 125, h: 125, text: t("Kreis"), secondary: "", bg: "#e9defa", color: "#594b72" },
  triangle: { type: "triangle", w: 145, h: 130, text: t("Dreieck"), secondary: "", bg: "#f5d9e5", color: "#87566f" },
  star: { type: "star", w: 140, h: 140, text: t("Stern"), secondary: "", bg: "#ffe7ae", color: "#8c6d35", points: 5 },
  hexagon: { type: "hexagon", w: 145, h: 145, text: t("Vieleck"), secondary: "", bg: "#d5e9df", color: "#4f7560", points: 6 },
  heart: { type: "heart", w: 140, h: 125, text: t("Herz"), secondary: "", bg: "#f8d3df", color: "#8a4d68" },
  roundrect: { type: "roundrect", w: 190, h: 115, text: t("Rechteck"), secondary: "", bg: "#d9e7f7", color: "#4d6485" },
  banner: { type: "banner", w: 270, h: 75, text: t("Mein Thema"), secondary: "", bg: "#f3cddd", color: "#87536e" },
  photo: { type: "photo", w: 200, h: 165, text: "", secondary: "", bg: "#ffffff", color: "#2b2540" },
  flower: { type: "flower", w: 220, h: 220, text: t("Blütenmitte"), secondary: t("Blatt 1|Blatt 2|Blatt 3|Blatt 4|Blatt 5"), bg: "#f4d7e5", color: "#80516b" },
  fan1: { type: "fan1", w: 250, h: 200, text: t("Fächer"), secondary: t("Thema 1|Thema 2|Thema 3|Thema 4"), bg: "#e8def8", color: "#62517f" },
  foldcross: { type: "foldcross", w: 230, h: 230, text: t("Mitte"), secondary: t("Oben|Rechts|Unten|Links"), bg: "#e7dafa", color: "#63517e" },
  hexfold: { type: "hexfold", w: 200, h: 350, text: t("Sechseck"), secondary: t("Innenseite oben|Innenseite unten"), bg: "#d8e9df", color: "#4f7560" },
  flipflap: { type: "flipflap", w: 225, h: 215, text: t("Flip-Flap"), secondary: t("Klappe 1\nText 1|Klappe 2\nText 2|Klappe 3\nText 3|Klappe 4\nText 4|Klappe 5\nText 5"), bg: "#e7dafa", color: "#63517e" },
  foldheart: { type: "foldheart", w: 260, h: 260, text: t("Faltherz"), secondary: t("Herz 1|Herz 2|Herz 3|Herz 4"), bg: "#f4d7e5", color: "#80516b" },
  envelope: { type: "envelope", w: 240, h: 240, text: t("Umschlagbuch"), secondary: t("Oben|Rechts|Unten|Links|Mitte"), bg: "#d9e7f7", color: "#3f5a7d" },
  stepbook: { type: "stepbook", w: 200, h: 260, text: t("Stufenbuch"), secondary: t("Thema 1\nText 1|Thema 2\nText 2|Thema 3\nText 3|Thema 4\nText 4"), bg: "#d5e9df", color: "#2f5c48" },
  matchbook: { type: "matchbook", w: 170, h: 200, text: t("Streichholzheft"), secondary: t("Dein Text im Inneren."), bg: "#f6d9c4", color: "#7a4526" },
  pullstrip: { type: "pullstrip", w: 170, h: 240, text: t("Ziehstreifen"), secondary: t("Fakt 1|Fakt 2|Fakt 3|Fakt 4"), bg: "#d9e7f7", color: "#3f5a7d" }
};

// Vibrant spawn colors; text stays dark ink so it reads on every one of them.
export const vibrantColors = [
  "#ff6b6b", "#ff9f43", "#feca57", "#9be15d", "#2ed573",
  "#1dd1a1", "#00d2d3", "#48dbfb", "#54a0ff", "#5f7cff",
  "#8c7ae6", "#c56cf0", "#f368e0", "#ff6b9d", "#ff5e57",
  "#ffa502", "#badc58", "#00cec9", "#74b9ff", "#fd79a8"
];
export const INK_COLOR = "#2b2540";

// One name per color, shared by the color swatches and the print view.
export const colorNames = {
  "#ff6b6b": t("Koralle"),
  "#ff9f43": t("Orange"),
  "#feca57": t("Sonnengelb"),
  "#9be15d": t("Hellgrün"),
  "#2ed573": t("Grün"),
  "#1dd1a1": t("Smaragd"),
  "#00d2d3": t("Türkis"),
  "#48dbfb": t("Hellblau"),
  "#54a0ff": t("Azurblau"),
  "#5f7cff": t("Blau"),
  "#8c7ae6": t("Violett"),
  "#c56cf0": t("Lila"),
  "#f368e0": t("Pink"),
  "#ff6b9d": t("Rosa"),
  "#ff5e57": t("Rot"),
  "#ffa502": t("Dunkelorange"),
  "#badc58": t("Limette"),
  "#00cec9": t("Petrol"),
  "#74b9ff": t("Himmelblau"),
  "#fd79a8": t("Altrosa"),
  "#e7dafa": t("Lavendel"),
  "#f8d3df": t("Rosé"),
  "#ffe7ae": t("Pastellgelb"),
  "#d5e9df": t("Mintgrün"),
  "#d9e7f7": t("Pastellblau"),
  "#fff3cf": t("Creme"),
  "#ffffff": t("Weiß")
};

export const FOLDSTRIP_MAX = 10;
export const MAX_ELEMENTS = 500;

export const squareTypes = new Set(["flower", "wheel", "foldheart", "envelope", "foldcross", "circle"]);

export const catalogTypes = new Set([
  "wheel", "flower", "pocket", "fan1", "foldstrip", "foldcross",
  "hexfold", "flipflap", "foldheart", "envelope", "stepbook", "matchbook", "pullstrip"
]);
export const multiPartCounts = {
  foldstrip: 4, wheel: 4, flower: 5, pocket: 1,
  fan1: 4, foldcross: 4,
  hexfold: 2, flipflap: 5, foldheart: 4, envelope: 5, stepbook: 4, pullstrip: 4, booklet: 4
};
export const minPartCounts = { flower: 3, wheel: 2, pocket: 1, fan1: 2, foldstrip: 2, foldcross: 2, hexfold: 2, flipflap: 2, foldheart: 4, envelope: 5, stepbook: 3, pullstrip: 2, booklet: 2 };

// Short craft guides shown in the info popup: what it is, how to build it, a tip.
export const templateInfo = {
  matchbook: {
    what: "Ein Streichholzheft ist ein kleines Heft, dessen Deckel unter einen umgeklappten Streifen am unteren Rand gesteckt wird.",
    steps: ["Einen länglichen Streifen ausschneiden.", "Unten ein kurzes Stück hochfalten und an den Seiten festheften.", "Den oberen Teil herunterklappen, unter den Streifen stecken und die Rückseite aufkleben."],
    tip: "Vorne steht die Frage oder der Titel, innen die Antwort."
  },
  pullstrip: {
    what: "Ein Ziehstreifen steckt in einer Hülle. Beim Herausziehen erscheint ein Fakt nach dem anderen.",
    steps: ["Eine Hülle falten und an den Seiten zukleben, oben offen lassen.", "Einen schmaleren Streifen zuschneiden und untereinander beschriften.", "Den Streifen hineinstecken und die Rückseite der Hülle aufkleben."],
    tip: "Ordne die Fakten so, dass sie beim Ziehen eine Reihenfolge ergeben, z. B. einen Ablauf."
  },
  stepbook: {
    what: "Ein Stufenbuch besteht aus Blättern, die oben zusammengeheftet und unterschiedlich lang sind. So bleibt von jedem die Überschrift sichtbar.",
    steps: ["Mehrere Streifen gleicher Breite und wachsender Länge ausschneiden.", "Oben bündig übereinanderlegen und zusammenheften.", "Unten die Überschriften schreiben und das längste Blatt aufkleben."],
    tip: "Drei bis fünf Stufen lassen sich am besten blättern."
  },
  envelope: {
    what: "Ein Umschlagbuch ist ein Quadrat mit vier Dreiecksklappen, die sich wie ein Briefumschlag über der Mitte schließen.",
    steps: ["Ein Quadrat mit vier Dreiecken an den Seiten als ein Stück ausschneiden.", "Die Dreiecke an den gestrichelten Linien zur Mitte falten.", "Die Rückseite des mittleren Quadrats auf das Lapbook kleben."],
    tip: "Schreibe die Frage oder Überschrift auf jede Klappe und die Zusammenfassung in die Mitte."
  },
  foldheart: {
    what: "Vier Herzen treffen sich mit den Spitzen in der Mitte und lassen sich zu einem einzigen Herz zusammenfalten.",
    steps: ["Vier gleich große Herzen mit den Spitzen aneinander zeichnen und als ein Stück ausschneiden.", "Die Linien zwischen den Herzen falzen und die Herzen nacheinander übereinanderklappen.", "Die Rückseite des untersten Herzens auf das Lapbook kleben."],
    tip: "Schreibe auf jedes Herz einen eigenen Fakt. Der Titel erscheint auf dem geschlossenen Herz."
  },
  flap: {
    what: "Eine Klappe versteckt Text oder Bilder unter einem Deckblatt, das sich nach oben aufklappen lässt.",
    steps: ["Rechteck ausschneiden, an der oberen Kante einen Klebestreifen von ca. 1 cm lassen.", "Den Streifen falten und nur diesen Streifen aufkleben, nicht die ganze Klappe.", "Unter der Klappe den Text oder das Bild aufschreiben oder aufkleben."],
    tip: "Beschrifte die Vorderseite mit einer Frage und verstecke die Antwort darunter."
  },
  foldstrip: {
    what: "Das Faltbuch ist ein Papierstreifen, der im Zickzack gefaltet wird (Leporello, Akkordeon). Er lässt sich nach unten oder zur Seite aufziehen und zeigt alle Seiten nebeneinander.",
    steps: ["Einen langen Papierstreifen in gleich große Seiten einteilen.", "Die Seiten abwechselnd nach vorne und nach hinten falten (Zickzack).", "Die erste Seite auf das Lapbook kleben, die anderen bleiben frei beweglich."],
    tip: "Mit Falzbein oder Lineal falzen. Senkrecht eignet sich für Zeitleisten, waagerecht für Vergleiche."
  },
  booklet: {
    what: "Das Mini-Buch ist ein kleines Heft: Der Deckel und jedes Blatt lassen sich umblättern, sodass links und rechts je eine Seite sichtbar ist.",
    steps: ["Mehrere Blätter in der Mitte falten und ineinanderlegen (ein Blatt = 4 Seiten), die Falz ist der Buchrücken.", "Entlang der gestrichelten Linie den Rücken des Hefts nur an der Rückseite mit Kleber auf das Lapbook kleben.", "Auf den Deckel den Titel schreiben, innen jede Seite beschriften."],
    tip: "Klebe das Buch mit dem Rücken nach oben, dann blätterst du wie bei einem Notizblock."
  },
  pocket: {
    what: "Die Tasche nimmt Kärtchen auf, die man herausziehen und wieder zurückstecken kann.",
    steps: ["Rechteck ausschneiden und das untere Drittel nach oben falten.", "Die Seitenränder (Klebelaschen) mit Kleber fixieren, oben bleibt die Tasche offen.", "Kärtchen in passender Größe ausschneiden und beschriften."],
    tip: "Tippe auf die Tasche, um Karten herauszuziehen. Der Pfeil zeigt alle groß an."
  },
  wheel: {
    what: "Die Drehscheibe zeigt durch ein Fenster immer nur einen Abschnitt, den man durch Drehen wechselt.",
    steps: ["Zwei gleich große Kreise ausschneiden.", "Den oberen Kreis mit einem Fenster in Segmentgröße versehen (ein Viertel bei 4 Teilen).", "Beide in der Mitte mit einer Musterbeutelklammer verbinden und den unteren Kreis in Segmente einteilen."],
    tip: "Ziehe im Fenster, um die Scheibe von Hand zu drehen."
  },
  flower: {
    what: "Die Blume hat ein Mittelteil und Blütenblätter, die über der Mitte zusammengeklappt werden.",
    steps: ["Mittelteil und Blütenblätter in einem Stück ausschneiden.", "Jedes Blatt entlang der Kante zum Mittelteil falten.", "Das Mittelteil aufkleben, die Blätter bleiben frei und werden nach innen geklappt."],
    tip: "Tippe auf einzelne Blätter oder klappe alle mit dem Pfeil unten rechts auf und zu."
  },
  fan1: {
    what: "Der Fächer besteht aus mehreren Streifen, die an einem Ende drehbar befestigt sind.",
    steps: ["Gleich lange Streifen mit abgerundeten Enden ausschneiden.", "Am unteren Ende ein Loch stanzen und alle Streifen mit einer Musterbeutelklammer verbinden.", "Jeden Streifen beschriften und auffächern."],
    tip: "Ziehe im offenen Fächer einzelne Streifen um die Klammer."
  },
  foldcross: {
    what: "Das Faltkreuz hat mehrere Klappen (standardmäßig vier), die über der Mitte zusammentreffen und wie ein Briefumschlag schließen.",
    steps: ["Ein Quadrat ausschneiden und in neun gleiche Felder einteilen.", "Die vier Eckfelder wegschneiden, sodass ein Kreuz entsteht.", "Die Arme zur Mitte falten und die Mitte aufkleben."],
    tip: "Innen steht der Text, außen kann ein Titel auf die Klappen."
  },
  hexfold: {
    what: "Das Falt-Sechseck besteht aus zwei übereinanderliegenden Sechsecken: Das obere klappt nach unten auf das untere und zeigt dabei seine Innenseite.",
    steps: ["Zwei gleiche Sechsecke ausschneiden und das untere auf das Lapbook kleben.", "Das obere Sechseck an der gemeinsamen Kante festkleben, sodass es sich nach unten klappen lässt.", "Außen den Titel schreiben, innen beide Flächen beschriften."],
    tip: "Ein Sechseck lässt sich leichter zeichnen, wenn du einen Kreis in sechs Teile teilst."
  },
  flipflap: {
    what: "Beim Flip-Flap werden mehrere eingeschnittene Klappen links an einem gemeinsamen Falzrücken gehalten und lassen sich einzeln nach links aufklappen.",
    steps: ["Ein Rechteck in der Mitte falten und die Rückseite auf das Lapbook kleben.", "Die obere Seite von rechts bis zur Falzlinie in gleich große Streifen einschneiden.", "Vorn auf jede Klappe ein Stichwort schreiben und die Erklärung darunter auf die Innenseite."],
    tip: "Klappe die Streifen einzeln nach links auf, um Frage und Antwort zu trennen."
  },
  note: { what: "Eine Notizkarte für kurze Texte.", steps: ["Karte ausschneiden.", "Beschriften.", "Aufkleben."], tip: "Stichworte statt ganzer Sätze passen besser auf kleine Karten." },
  circle: { what: "Ein Kreis als Schmuck oder Textfeld.", steps: ["Mit einem Zirkel oder einer Schablone aufzeichnen.", "Ausschneiden.", "Aufkleben."], tip: "Ein Glas als Schablone funktioniert gut." },
  triangle: { what: "Ein Dreieck als Schmuck oder Textfeld.", steps: ["Mit dem Geodreieck aufzeichnen.", "Ausschneiden.", "Aufkleben."], tip: "Gleichseitige Dreiecke wirken besonders ordentlich." },
  star: { what: "Ein Stern mit 4 bis 12 Zacken als Schmuck oder Textfeld.", steps: ["Zackenzahl wählen und eine Schablone aufzeichnen.", "Ausschneiden.", "Aufkleben."], tip: "Falte das Papier vor dem Schneiden, so wird der Stern gleichmäßig." },
  hexagon: { what: "Ein Vieleck mit 3 bis 12 Ecken als Schmuck oder Textfeld (Standard: Sechseck).", steps: ["Einen Kreis in gleich große Teile teilen und die Punkte verbinden.", "Ausschneiden.", "Aufkleben."], tip: "Sechsecke lassen sich lückenlos aneinanderlegen." },
  heart: { what: "Ein Herz als Schmuck oder Textfeld.", steps: ["Eine Herzhälfte auf gefaltetes Papier zeichnen.", "Ausschneiden und aufklappen.", "Beschriften und aufkleben."], tip: "Durch das Falten wird das Herz auf beiden Seiten gleich." },
  roundrect: { what: "Ein Rechteck mit runden Ecken für Karten und Textfelder.", steps: ["Rechteck zeichnen und ausschneiden.", "Die Ecken mit der Schere abrunden, eine Münze dient als Schablone.", "Beschriften und aufkleben."], tip: "Runde Ecken sind beim Anfassen angenehmer als spitze." },
  banner: { what: "Ein Banner für Titel und Überschriften.", steps: ["Streifen ausschneiden.", "Die Enden dreieckig einschneiden.", "Titel aufschreiben und aufkleben."], tip: "Große Schrift und kurze Titel wirken am besten." },
  photo: { what: "Ein Bildfeld für Fotos, Zeichnungen oder Grafiken – wie ein eingeklebtes Bild mit optionaler Bildunterschrift.", steps: ["Bild passend ausschneiden.", "Rückseite dünn mit Kleber bestreichen.", "Auf das Lapbook kleben und bei Bedarf beschriften."], tip: "Mit einer kurzen Bildunterschrift erklärst du sofort, was auf dem Bild zu sehen ist." }
};

if (lang === "en") Object.assign(templateInfo, guidesEn);

// Display name of an element type, used in the UI.
export function typeName(type) {
  const names = {
    flap: t("Klappe"), foldstrip: t("Faltbuch"), booklet: t("Mini-Buch"), pocket: t("Tasche"),
    wheel: t("Drehscheibe"), note: t("Notizkarte"), circle: t("Kreis"),
    triangle: t("Dreieck"), star: t("Stern"), hexagon: t("Vieleck"), banner: t("Banner"), heart: t("Herz"), roundrect: t("Rechteck"),
    photo: t("Bild"),
    flower: t("Blume"), fan1: t("Fächer"),
    foldcross: t("Faltkreuz"), hexfold: t("Falt-Sechseck"),
    flipflap: t("Flip-Flap"), foldheart: t("Faltherz"), envelope: t("Umschlagbuch"), stepbook: t("Stufenbuch"),
    matchbook: t("Streichholzheft"),
    pullstrip: t("Ziehstreifen")
  };
  return names[type] || t("Element");
}

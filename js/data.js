// Static project data: templates, catalog groups, part counts, info texts and colors.
// Star spikes / polygon corners per type: [min, max].
export const pointRanges = { star: [4, 12], hexagon: [3, 12] };

export const templates = {
  flap: { type: "flap", w: 190, h: 150, text: "Hier öffnen", secondary: "Deine geheime Info steht hier.", bg: "#e7dafa", color: "#63517e" },
  foldstrip: { type: "foldstrip", w: 200, h: 320, text: "Faltbuch", secondary: "Seite 1|Seite 2|Seite 3|Seite 4", bg: "#e5dafa", color: "#5f4b87", dir: "vertical" },
  booklet: { type: "booklet", w: 155, h: 180, text: "Mini-Buch", secondary: "Innenseite des Deckels|Seite 1|Seite 2|Seite 3", bg: "#d9cdf2", color: "#5f4b87" },
  pocket: { type: "pocket", w: 190, h: 150, text: "Wissens-Tasche", secondary: "Karte 1", bg: "#e6dafa", color: "#62517f" },
  wheel: { type: "wheel", w: 200, h: 200, text: "Drehen", secondary: "Thema 1|Thema 2|Thema 3|Thema 4", bg: "#e7dcf8", color: "#7055a4" },
  note: { type: "note", w: 180, h: 120, text: "Schreibe hier deine Notiz.", secondary: "", bg: "#fff3cf", color: "#725a32" },
  circle: { type: "circle", w: 125, h: 125, text: "Kreis", secondary: "", bg: "#e9defa", color: "#594b72" },
  triangle: { type: "triangle", w: 145, h: 130, text: "Dreieck", secondary: "", bg: "#f5d9e5", color: "#87566f" },
  star: { type: "star", w: 140, h: 140, text: "Stern", secondary: "", bg: "#ffe7ae", color: "#8c6d35", points: 5 },
  hexagon: { type: "hexagon", w: 145, h: 145, text: "Vieleck", secondary: "", bg: "#d5e9df", color: "#4f7560", points: 6 },
  heart: { type: "heart", w: 140, h: 125, text: "Herz", secondary: "", bg: "#f8d3df", color: "#8a4d68" },
  roundrect: { type: "roundrect", w: 190, h: 115, text: "Rechteck", secondary: "", bg: "#d9e7f7", color: "#4d6485" },
  banner: { type: "banner", w: 270, h: 75, text: "Mein Thema", secondary: "", bg: "#f3cddd", color: "#87536e" },
  photo: { type: "photo", w: 200, h: 165, text: "", secondary: "", bg: "#ffffff", color: "#2b2540" },
  flower: { type: "flower", w: 220, h: 220, text: "Blütenmitte", secondary: "Blatt 1|Blatt 2|Blatt 3|Blatt 4|Blatt 5", bg: "#f4d7e5", color: "#80516b" },
  fan1: { type: "fan1", w: 250, h: 200, text: "Fächer", secondary: "Thema 1|Thema 2|Thema 3|Thema 4", bg: "#e8def8", color: "#62517f" },
  foldcross: { type: "foldcross", w: 230, h: 230, text: "Mitte", secondary: "Oben|Rechts|Unten|Links", bg: "#e7dafa", color: "#63517e" },
  hexfold: { type: "hexfold", w: 200, h: 350, text: "Sechseck", secondary: "Innenseite oben|Innenseite unten", bg: "#d8e9df", color: "#4f7560" },
  flipflap: { type: "flipflap", w: 225, h: 215, text: "Flip-Flap", secondary: "Klappe 1\nText 1|Klappe 2\nText 2|Klappe 3\nText 3|Klappe 4\nText 4|Klappe 5\nText 5", bg: "#e7dafa", color: "#63517e" },
  foldheart: { type: "foldheart", w: 230, h: 230, text: "Faltherz", secondary: "Herz 1\nText 1|Herz 2\nText 2|Herz 3\nText 3|Herz 4\nText 4", bg: "#f4d7e5", color: "#80516b" }
};

// Vibrant spawn colors; text stays dark ink so it reads on every one of them.
export const vibrantColors = [
  "#ff6b6b", "#ff9f43", "#feca57", "#9be15d", "#2ed573",
  "#1dd1a1", "#00d2d3", "#48dbfb", "#54a0ff", "#5f7cff",
  "#8c7ae6", "#c56cf0", "#f368e0", "#ff6b9d", "#ff5e57",
  "#ffa502", "#badc58", "#00cec9", "#74b9ff", "#fd79a8"
];
export const INK_COLOR = "#2b2540";

export const FOLDSTRIP_MAX = 10;
export const MAX_ELEMENTS = 500;

export const squareTypes = new Set(["flower", "wheel", "foldheart", "foldcross", "circle"]);

export const catalogTypes = new Set([
  "wheel", "flower", "pocket", "fan1", "foldstrip", "foldcross",
  "hexfold", "flipflap", "foldheart"
]);
export const multiPartCounts = {
  foldstrip: 4, wheel: 4, flower: 5, pocket: 1,
  fan1: 4, foldcross: 4,
  hexfold: 2, flipflap: 5, foldheart: 4, booklet: 4
};
export const minPartCounts = { flower: 3, wheel: 2, pocket: 1, fan1: 2, foldstrip: 2, foldcross: 2, hexfold: 2, flipflap: 2, foldheart: 2, booklet: 2 };

// Short craft guides shown in the info popup: what it is, how to build it, a tip.
export const templateInfo = {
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
    tip: "Tippe auf die Tasche, um die Karten im Popup einzeln anzusehen."
  },
  wheel: {
    what: "Die Drehscheibe zeigt durch ein Fenster immer nur einen Abschnitt, den man durch Drehen wechselt.",
    steps: ["Zwei gleich große Kreise ausschneiden.", "Den oberen Kreis mit einem Fenster in Segmentgröße versehen (ein Viertel bei 4 Teilen).", "Beide in der Mitte mit einer Musterbeutelklammer verbinden und den unteren Kreis in Segmente einteilen."],
    tip: "Die Beschriftung steht im unteren Kreis jeweils in der Mitte jedes Segments."
  },
  flower: {
    what: "Die Blume hat ein Mittelteil und Blütenblätter, die über der Mitte zusammengeklappt werden.",
    steps: ["Mittelteil und Blütenblätter in einem Stück ausschneiden.", "Jedes Blatt entlang der Kante zum Mittelteil falten.", "Das Mittelteil aufkleben, die Blätter bleiben frei und werden nach innen geklappt."],
    tip: "Mit dem Pfeil unten rechts klappst du alle Blätter nacheinander auf."
  },
  fan1: {
    what: "Der Fächer besteht aus mehreren Streifen, die an einem Ende drehbar befestigt sind.",
    steps: ["Gleich lange Streifen mit abgerundeten Enden ausschneiden.", "Am unteren Ende ein Loch stanzen und alle Streifen mit einer Musterbeutelklammer verbinden.", "Jeden Streifen beschriften und auffächern."],
    tip: "Klammer nicht zu fest anziehen, sonst lassen sich die Streifen schlecht drehen."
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
  foldheart: {
    what: "Das Faltherz besteht aus mehreren Herzen, die sternförmig um eine gemeinsame Mitte angeordnet sind. Die obere Herzhälfte jedes Herzens klappt nach innen zu und versteckt darunter weiteren Text.",
    steps: ["Mittelkreis und mehrere gleich große Herzen sternförmig aneinanderzeichnen und ausschneiden.", "Jedes Herz an der waagerechten Falzlinie zwischen den oberen Rundungen und der Spitze falten.", "Den Mittelkreis auf das Lapbook kleben, die oberen Herzhälften beschriften und einklappen."],
    tip: "Schreibe pro Herzblatt in die erste Zeile die Überschrift für die Klappe und in weitere Zeilen den Text darunter."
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

// Display name of an element type, used in the UI.
export function typeName(type) {
  const names = {
    flap: "Klappe", foldstrip: "Faltbuch", booklet: "Mini-Buch", pocket: "Tasche",
    wheel: "Drehscheibe", note: "Notizkarte", circle: "Kreis",
    triangle: "Dreieck", star: "Stern", hexagon: "Vieleck", banner: "Banner", heart: "Herz", roundrect: "Rechteck",
    photo: "Bild",
    flower: "Blume", fan1: "Fächer",
    foldcross: "Faltkreuz", hexfold: "Falt-Sechseck",
    flipflap: "Flip-Flap", foldheart: "Faltherz"
  };
  return names[type] || "Element";
}

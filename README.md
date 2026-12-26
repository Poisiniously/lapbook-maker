# Lapbook Maker

A browser-based lapbook editor: build a lapbook with foldable elements, try them out on screen, then print the cutting patterns and craft it for real. The interface is German only.

**Live:** https://poisiniously.github.io/lapbook-maker/

## Shapes

| Group | Shapes (German names as in the app) |
| --- | --- |
| Klappen & Taschen | Klappe, Mini-Buch, Tasche |
| Aufklappen & Blättern | Stufenbuch, Streichholzheft, Ziehstreifen, Faltbuch, Flip-Flap |
| Drehen & Fächern | Drehscheibe, Fächer |
| Faltformen | Blume, Faltherz, Umschlagbuch, Faltkreuz, Falt-Sechseck |
| Formen & Karten | Banner, Dreieck, Herz, Kreis, Notizkarte, Rechteck, Stern, Vieleck, Bild |

Each shape has an info popup with a short craft guide.

## Editing

- Drag, resize, rotate, recolor, duplicate, reorder and delete elements.
- Multi-part shapes have one text field per part. The limits depend on the shape (for example up to 10 pages in a Faltbuch, 5 facts in a Ziehstreifen).
- Photos can be cropped.
- Undo and redo, zoom (pinch with two fingers on touchscreens), light and dark mode.

| Shortcut | Action |
| --- | --- |
| Ctrl/Cmd + Z, Ctrl/Cmd + Shift + Z or Y | Undo, redo |
| Ctrl/Cmd + C, X, V, D | Copy, cut, paste, duplicate |
| Arrow keys (with Shift: 10 units) | Move the selected element |
| Delete / Backspace | Delete |
| Ctrl/Cmd + 0 | Zoom to 100 % |

## Printing cutting patterns

Select an element and press **Schnittmuster drucken**, or use **Alle Schnittmuster drucken** for the whole lapbook.

- Black outlines only, so you can print on colored paper. Each paper color gets its own pages.
- Solid line = cut, dashed = fold, hatched = glue, thick mark = staple.
- **Mit Text** also prints titles and texts.
- Print on A4 at 100 % scale. Check the 50 mm ruler on the page.
- The open lapbook counts as roughly A2 (1 unit = 0.6 mm). Pieces that do not fit are scaled down and labeled.

## Saving and sharing

- The project is saved automatically in the browser (local storage) on the current device.
- **Export** and **Import** (the arrow icons) save and load a JSON file. Use it as a backup or to move to another browser.

## Collaboration (Zusammen)

Live editing in rooms, using Firebase (Google sign-in and Firestore). If you run your own copy:

1. Create a Firebase project and put its config in `firebase-applet-config.json`.
2. Enable Google sign-in and add your domain to the authorized domains.
3. Publish `firestore.rules`. Do this again whenever the file changes, for example after a new shape was added. Pushing to GitHub does not deploy the rules.

## Development

Plain ES modules, no bundler. Requires Node 18 or newer.

```sh
npm install
npm start       # http://localhost:3000
npm test
npm run lint
npm run build   # syntax check only
```

- Pushing to `main` publishes the site through GitHub Pages.
- When you change a JS or CSS file, raise the `?v=` cache number in `index.html`, `app.js` and `js/`.
- A new shape also needs entries in `firestore.rules`, `firebase-blueprint.json` and a print pattern in `js/print-templates.js`.

## License

GNU AGPL v3, see [LICENSE](LICENSE).

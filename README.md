# Lapbook Maker

A browser-based lapbook editor: build a lapbook with foldable elements, try them out on screen, then print the cutting patterns and craft it for real. The interface is available in German and English: it follows the device language on the first visit, and the DE/EN button next to the theme toggle switches it.

**Live:** https://poisiniously.github.io/lapbook-maker/

## Shapes

| Group | Shapes |
| --- | --- |
| Flaps & pockets | Flap, Mini book, Pocket |
| Unfold & flip | Step book, Matchbook, Pull strip, Fold-out book, Flip-flap |
| Turn & fan | Spinner wheel, Fan |
| Folded shapes | Flower, Folding heart, Envelope book, Folding cross, Folding hexagon |
| Shapes & cards | Banner, Triangle, Heart, Circle, Note card, Rectangle, Star, Polygon, Picture |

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

- The project is saved automatically in the browser (IndexedDB, or local storage where that is missing) on the current device.
- **My lapbooks** (header button) keeps several lapbooks: create, open, duplicate and delete them. Importing a file adds a new one. Needs IndexedDB.
- **Export** and **Import** (the arrow icons) save and load a JSON file. Use it as a backup or to move to another browser.

## Offline use

After one visit with internet the app also starts offline (`sw.js` keeps a copy). Editing, saving, My lapbooks, printing, import and export work; Zusammen needs a connection. Online you always get the newest version. It depends on browser support for service workers.

## Collaboration (Zusammen)

Live editing in rooms, using Firebase. A Google user creates a room; anyone with the code joins as an anonymous guest. If you run your own copy:

1. Create a Firebase project and put its config in `firebase-applet-config.json`.
2. Enable Google and Anonymous sign-in and add your domain to the authorized domains.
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

- UI texts are written in German and wrapped in `t()` (`js/i18n.js`); add the English version to `js/i18n-en.js`. `npm test` reports missing ones.
- Pushing to `main` runs the tests and, if they pass, publishes the site to GitHub Pages (repository setting: Pages source "GitHub Actions").
- When you change a JS or CSS file, raise the `?v=` cache number in `index.html`, `app.js` and `js/`.
- A new shape also needs entries in `firestore.rules`, `firebase-blueprint.json` and a print pattern in `js/print-templates.js`.

## License

GNU AGPL v3, see [LICENSE](LICENSE).

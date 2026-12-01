// Shared mutable app state. Only app.js creates it; the modules read and write its fields.
export const state = { project: null, zoom: 1, drag: null, pocketView: null, clipboard: null, clipboardFromCut: false, pasteCount: 0 };

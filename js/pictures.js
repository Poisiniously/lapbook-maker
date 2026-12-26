// Keeps every picture in memory once; undo snapshots only hold short references.
const KEYS = new Set(["image", "drawing"]);
const refs = new Map(); // picture -> reference
const pictures = new Map(); // reference -> picture
let counter = 0;

export function packProject(project) {
  return JSON.stringify(project, function (key, value) {
    if (!KEYS.has(key) || typeof value !== "string" || !value) return value;
    let ref = refs.get(value);
    if (!ref) {
      ref = "img:" + (++counter);
      refs.set(value, ref);
      pictures.set(ref, value);
    }
    return ref;
  });
}

export function unpackProject(json) {
  return JSON.parse(json, function (key, value) {
    return KEYS.has(key) && pictures.has(value) ? pictures.get(value) : value;
  });
}

// Forgets the pictures that none of these snapshots uses any more.
export function prunePictures(snapshots) {
  pictures.forEach(function (picture, ref) {
    const used = snapshots.some(function (json) { return json && json.includes('"' + ref + '"'); });
    if (used) return;
    pictures.delete(ref);
    refs.delete(picture);
  });
}

export function pictureCount() {
  return pictures.size;
}

// Encodes pictures small enough for the sync limits, so none of them gets dropped.
import { MAX_PHOTO_IMAGE_LEN, MAX_COVER_IMAGE_LEN } from "./collab-schema.js?v=modules-47";

export { MAX_PHOTO_IMAGE_LEN, MAX_COVER_IMAGE_LEN };

function copyCanvas(source, scale, background) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round((source.width || source.naturalWidth) * scale));
  canvas.height = Math.max(1, Math.round((source.height || source.naturalHeight) * scale));
  const ctx = canvas.getContext("2d");
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// Lowers the quality first, then the dimensions. Returns null if nothing fits.
// With "alpha" the transparency is kept (WebP, or PNG where WebP is missing).
export function encodeWithinLimit(canvas, maxLength, alpha) {
  for (let scale = 1; scale > 0.1; scale *= 0.8) {
    const source = scale === 1 ? canvas : copyCanvas(canvas, scale);
    for (const quality of [0.85, 0.7, 0.55]) {
      let url = source.toDataURL("image/webp", quality);
      // iPad and iPhone cannot write WebP and return a PNG instead.
      if (!url.startsWith("data:image/webp") && !alpha) url = copyCanvas(source, 1, "#ffffff").toDataURL("image/jpeg", quality);
      if (url.length <= maxLength) return url;
      if (url.startsWith("data:image/png")) break; // PNG has no quality setting
    }
  }
  return null;
}

// Re-encodes a stored picture only if it is over the limit.
export function shrinkDataUrl(dataUrl, maxLength, alpha) {
  if (!dataUrl || dataUrl.length <= maxLength) return Promise.resolve(dataUrl);
  return new Promise(function (resolve) {
    const img = new Image();
    img.onload = function () { resolve(encodeWithinLimit(copyCanvas(img, 1), maxLength, alpha) || dataUrl); };
    img.onerror = function () { resolve(dataUrl); };
    img.src = dataUrl;
  });
}

export async function shrinkProjectImages(project) {
  const cover = project.cover;
  if (cover) {
    cover.image = await shrinkDataUrl(cover.image, MAX_COVER_IMAGE_LEN);
    cover.drawing = await shrinkDataUrl(cover.drawing, MAX_COVER_IMAGE_LEN, true);
  }
  for (const item of project.elements) {
    if (item.type === "photo" && item.image) item.image = await shrinkDataUrl(item.image, MAX_PHOTO_IMAGE_LEN);
  }
}

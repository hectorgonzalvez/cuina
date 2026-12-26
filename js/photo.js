// Shrinks a picture until it weighs less than 100 KB.

export const MAX_BYTES = 100_000;
const QUALITIES = [0.82, 0.7, 0.58];
const MAX_SIDE = { pagina: 1700 }; // book pages keep more pixels, so the text stays readable

const encode = (canvas, type, q) => new Promise(ok => canvas.toBlob(ok, type, q));

export async function compressPhoto(file, kind) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  const longest = Math.max(img.width, img.height);
  try {
    for (let side = Math.min(MAX_SIDE[kind] || 1200, longest); side >= 50; side *= 0.82) {
      canvas.width = Math.max(1, Math.round(img.width * side / longest));
      canvas.height = Math.max(1, Math.round(img.height * side / longest));
      g.fillStyle = '#fff';
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const q of QUALITIES) {
        let blob = await encode(canvas, 'image/webp', q);
        if (blob?.type !== 'image/webp') blob = await encode(canvas, 'image/jpeg', q);
        if (blob && blob.size < MAX_BYTES) return blob;
      }
    }
    throw new Error('cannot compress');
  } finally { img.close(); }
}

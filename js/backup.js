// Backup file: a ZIP with receptes.json and the photos as normal image files.

import { normalizeRecipe, photoIds } from './recipe.js';
import { readZip, writeZip } from './zip.js';

export const JSON_NAME = 'receptes.json';
const EXT = { 'image/webp': 'webp', 'image/jpeg': 'jpg' };
const MIME = { webp: 'image/webp', jpg: 'image/jpeg' };

export const toJson = recipes => JSON.stringify({ version: 3, exported: new Date().toISOString(), recipes }, null, 1);
export const photoPath = (id, type) => `fotos/${id}.${EXT[type] || 'jpg'}`;
export function photoFromPath(path) {
  const m = /^fotos\/([\w-]{1,64})\.(webp|jpg)$/.exec(path);
  return m && { id: m[1], type: MIME[m[2]] };
}

export async function buildBackup(recipes, getPhoto) {
  const files = [{ name: JSON_NAME, bytes: new TextEncoder().encode(toJson(recipes)) }];
  let missing = 0;
  for (const id of new Set(recipes.filter(r => !r.deleted).flatMap(photoIds))) {
    const blob = await getPhoto(id);
    if (blob) files.push({ name: photoPath(id, blob.type), bytes: new Uint8Array(await blob.arrayBuffer()) });
    else missing++;
  }
  return { blob: writeZip(files), missing };
}

// Reads a ZIP backup, or the JSON file exported by the old version of the app
export async function readBackup(file) {
  const buffer = await file.arrayBuffer(), head = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  const photos = [];
  let json = buffer;
  if (head[0] === 0x50 && head[1] === 0x4b) {
    const entries = await readZip(buffer);
    json = entries.get(JSON_NAME);
    for (const [name, bytes] of entries) {
      const photo = photoFromPath(name);
      if (photo) photos.push({ id: photo.id, blob: new Blob([bytes], { type: photo.type }) });
    }
  }
  const data = JSON.parse(new TextDecoder().decode(json));
  if (!Array.isArray(data?.recipes)) throw new Error('no recipes');
  const recipes = data.recipes.map(normalizeRecipe).filter(Boolean);
  const used = new Set(recipes.filter(r => !r.deleted).flatMap(photoIds));
  return { recipes, photos: photos.filter(p => used.has(p.id)), invalid: data.recipes.length - recipes.length };
}

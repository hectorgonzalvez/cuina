// IndexedDB storage. This device always holds every recipe and photo.

import { photoIds } from './recipe.js';

let db;
const done = tx => new Promise((ok, ko) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => ko(tx.error); });
const result = req => new Promise((ok, ko) => { req.onsuccess = () => ok(req.result); req.onerror = () => ko(req.error); });

export async function openDb() {
  const req = indexedDB.open('la-meua-cuina', 1);
  req.onupgradeneeded = () => {
    req.result.createObjectStore('recipes', { keyPath: 'id' });
    req.result.createObjectStore('photos', { keyPath: 'id' });
  };
  db = await result(req);
}
export const allRecipes = () => result(db.transaction('recipes').objectStore('recipes').getAll());
export const getPhoto = async id => (await result(db.transaction('photos').objectStore('photos').get(id)))?.blob || null;
export const photoKeys = () => result(db.transaction('photos').objectStore('photos').getAllKeys());

// Recipes and their photos are written together, or not at all
export function save(recipes, photos = []) {
  const tx = db.transaction(['recipes', 'photos'], 'readwrite');
  photos.forEach(({ id, blob }) => tx.objectStore('photos').put({ id, blob }));
  recipes.forEach(r => tx.objectStore('recipes').put(r));
  return done(tx);
}

// Removes photos no live recipe uses. Runs at start-up, so deleting can be undone until then.
export async function cleanPhotos() {
  const tx = db.transaction(['recipes', 'photos'], 'readwrite'), photos = tx.objectStore('photos');
  const finished = done(tx);
  const used = new Set((await result(tx.objectStore('recipes').getAll())).filter(r => !r.deleted).flatMap(photoIds));
  for (const id of await result(photos.getAllKeys())) if (!used.has(id)) photos.delete(id);
  return finished;
}

// Keeps every device equal through a private GitHub repository: receptes.json, compra.json,
// menu.json and a fotos folder.
// Each device holds everything. The repository is only the meeting point, and photos are never deleted there.

import { JSON_NAME, MENU_NAME, listToJson, photoFromPath, photoPath, readBackup, toJson } from './backup.js';
import { cleanMenu } from './menu.js';
import { mergeRecipes, photoIds } from './recipe.js';
import { cleanItems, mergeItems } from './shopping.js';

export const REPO = 'hectorgonzalvez/cuina-dades';
const API = `https://api.github.com/repos/${REPO}/git/`;
// Apart from the recipes, so a device with an older version of the app leaves them alone
const LISTS = { shopping: ['compra.json', cleanItems], menu: [MENU_NAME, cleanMenu] };
const BATCH = 30;      // photos per commit, so an interrupted upload keeps most of its progress
const DOWNLOADS = 4;   // at the same time
const RETRIES = 5;

export const isKey = s => /^github_pat_\w+$/.test(s);

// kind: 'offline' | 'key' | 'access' | 'busy' | 'storage' | 'other'
export class SyncError extends Error {
  constructor(kind, status = '') { super(`sync: ${kind} ${status}`); this.kind = kind; this.status = status; }
}
function kindOf(res) {
  if (res.status === 401) return 'key';
  if (res.status === 429 || res.headers.get('retry-after') || res.headers.get('x-ratelimit-remaining') === '0') return 'busy';
  if (res.status === 403 || res.status === 404) return 'access';
  return res.status >= 500 ? 'busy' : 'other';
}

async function call(key, path, { method = 'GET', body, raw } = {}) {
  let res;
  try {
    res = await fetch(API + path, {
      method, cache: 'no-store', signal: AbortSignal.timeout(60000), body: body && JSON.stringify(body),
      headers: { Authorization: `Bearer ${key}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }
    });
    if (res.ok) return await (raw ? res.arrayBuffer() : res.json());
  } catch { throw new SyncError('offline'); }
  throw new SyncError(kindOf(res), res.status);
}

const pause = ms => new Promise(ok => setTimeout(ok, ms));
const toBase64 = async blob => btoa(Array.from(new Uint8Array(await blob.arrayBuffer()), b => String.fromCharCode(b)).join(''));
const usedPhotos = recipes => [...new Set(recipes.filter(r => !r.deleted).flatMap(photoIds))];

// Changes whenever a recipe or an item of a list does, because an edit always raises its updatedAt
const stampOf = device => [[...device.recipes().values()], ...Object.keys(LISTS).map(device.list)].map(list => `${list.length}:${list.reduce((sum, r) => sum + r.updatedAt, 0)}`).join('/');
const byId = list => new Map(list.map(x => [x.id, x]));
const isNewer = (list, than) => list.some(x => !(than.get(x.id)?.updatedAt >= x.updatedAt));

// `device` gives access to this device: recipes() → Map, saveRecipes, photoKeys, getPhoto, savePhoto,
// list(name) → array and saveList(name, array), both immediate.
// `seen` is what the last successful sync returned: if nothing has changed since, one request is enough.
export async function sync(device, key, seen, onPhotos = () => {}) {
  for (let conflicts = 0; conflicts < RETRIES;) {
    const head = (await call(key, 'ref/heads/main')).object.sha;
    if (seen === `${head} ${stampOf(device)}`) return seen;

    const tree = await call(key, `trees/${head}?recursive=1`);
    const files = new Map(tree.tree.filter(f => f.type === 'blob').map(f => [f.path, f.sha]));
    const remote = new Map();
    if (files.has(JSON_NAME)) {
      const { recipes } = await readBackup(new Blob([await call(key, `blobs/${files.get(JSON_NAME)}`, { raw: true })]));
      recipes.forEach(r => remote.set(r.id, r));
    }
    const lists = new Map();
    for (const [name, [path, clean]] of Object.entries(LISTS)) {
      lists.set(name, files.has(path) ? clean(JSON.parse(new TextDecoder().decode(await call(key, `blobs/${files.get(path)}`, { raw: true }))).items) : []);
    }
    const { write } = mergeRecipes(device.recipes(), [...remote.values()]);
    if (write.length) await device.saveRecipes(write);
    for (const [name, items] of lists) if (isNewer(items, byId(device.list(name)))) device.saveList(name, mergeItems(device.list(name), items));

    const local = [...device.recipes().values()], used = usedPhotos(local);
    const there = new Map();   // photo id → where it is in the repository
    for (const [path, sha] of files) {
      const photo = photoFromPath(path);
      if (photo) there.set(photo.id, { sha, type: photo.type });
    }
    await download(device, key, used, there, onPhotos);

    const upload = used.filter(id => !there.has(id));
    const entries = await uploadPhotos(device, key, upload.slice(0, BATCH), upload.length, onPhotos);
    // Taken together with what is sent, so an edit made during the upload is sent by the next sync
    const stamp = stampOf(device), file = (path, content) => entries.push({ path, mode: '100644', type: 'blob', content });
    const now = [...device.recipes().values()];
    if (isNewer(now, remote)) file(JSON_NAME, toJson(now));
    for (const [name, items] of lists) if (isNewer(device.list(name), byId(items))) file(LISTS[name][0], listToJson(device.list(name)));
    if (!entries.length) {
      if (upload.length > BATCH) throw new SyncError('storage');
      return `${head} ${stamp}`;
    }

    const next = await call(key, 'trees', { method: 'POST', body: { base_tree: tree.sha, tree: entries } });
    const commit = await call(key, 'commits', { method: 'POST', body: { message: 'Sincronitza', tree: next.sha, parents: [head] } });
    try {
      await call(key, 'refs/heads/main', { method: 'PATCH', body: { sha: commit.sha } });
    } catch (err) {
      // Another device was faster: start again from its version
      if (err.status !== 422 && err.status !== 409) throw err;
      conflicts++;
      await pause(500 * conflicts);
      continue;
    }
    if (upload.length <= BATCH) return `${commit.sha} ${stamp}`;
  }
  throw new SyncError('busy');
}

async function download(device, key, used, there, onPhotos) {
  const have = new Set(await device.photoKeys());
  const queue = used.filter(id => !have.has(id) && there.has(id)), total = queue.length;
  await Promise.all(Array.from({ length: DOWNLOADS }, async () => {
    for (let id; (id = queue.shift());) {
      const { sha, type } = there.get(id), bytes = await call(key, `blobs/${sha}`, { raw: true });
      await device.savePhoto({ id, blob: new Blob([bytes], { type }) });
      onPhotos('down', total - queue.length, total);
    }
  }));
}

async function uploadPhotos(device, key, ids, total, onPhotos) {
  const entries = [];
  for (const [i, id] of ids.entries()) {
    const blob = await device.getPhoto(id);
    if (!blob) continue;
    onPhotos('up', i + 1, total);
    const { sha } = await call(key, 'blobs', { method: 'POST', body: { content: await toBase64(blob), encoding: 'base64' } });
    entries.push({ path: photoPath(id, blob.type), mode: '100644', type: 'blob', sha });
    // GitHub asks for a second between uploads when there are many
    if (total > 20) await pause(1000);
  }
  return entries;
}

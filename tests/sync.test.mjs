// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { newEntry } from '../js/menu.js';
import { SyncError, isKey, sync } from '../js/sync.js';

// A small GitHub: commits point to trees, trees to blobs
function fakeGitHub() {
  const objects = new Map(), g = { head: '', requests: 0, onPatch: null, fail: null, objects };
  let n = 0;
  const put = o => { const sha = `s${++n}`; objects.set(sha, o); return sha; };
  g.head = put({ tree: put({ files: {} }), parents: [] });
  g.files = () => objects.get(objects.get(g.head).tree).files;
  const reply = (body, status = 200, headers = {}) => new Response(body instanceof Uint8Array ? body : JSON.stringify(body), { status, headers });
  globalThis.fetch = async (url, { method, body }) => {
    g.requests++;
    if (g.fail) { const f = g.fail(method, url); if (f) return f; }
    const path = url.split('/git/')[1].split('?')[0], data = body && JSON.parse(body);
    if (path === 'ref/heads/main') return reply({ object: { sha: g.head } });
    if (method === 'GET' && path.startsWith('trees/')) {
      const sha = objects.get(path.slice(6)).tree;
      return reply({ sha, tree: Object.entries(objects.get(sha).files).map(([p, s]) => ({ path: p, sha: s, type: 'blob' })) });
    }
    if (method === 'GET') return reply(objects.get(path.slice(6)));
    if (path === 'blobs') return reply({ sha: put(new Uint8Array(Buffer.from(data.content, 'base64'))) });
    if (path === 'trees') {
      const files = { ...objects.get(data.base_tree).files };
      for (const f of data.tree) files[f.path] = f.sha || put(new TextEncoder().encode(f.content));
      return reply({ sha: put({ files }) });
    }
    if (path === 'commits') return reply({ sha: put(data) });
    if (g.onPatch) { const f = g.onPatch; g.onPatch = null; await f(); }
    if (objects.get(data.sha).parents[0] !== g.head) return reply({}, 422);
    g.head = data.sha;
    return reply({});
  };
  return g;
}
function fakeDevice(...list) {
  const recipes = new Map(list.map(r => [r.id, r])), photos = new Map();
  const lists = { shopping: [], menu: [] };
  return {
    list: name => lists[name], saveList: (name, l) => { lists[name] = l; },
    photos, recipes: () => recipes,
    saveRecipes: async l => l.forEach(r => recipes.set(r.id, r)),
    photoKeys: async () => [...photos.keys()],
    getPhoto: async id => photos.get(id) || null,
    savePhoto: async p => { photos.set(p.id, p.blob); }
  };
}
const recipe = (id, updatedAt, photo, name = id) => ({
  id, name, type: 'altres', prep: null, cook: null, servings: null, ingredients: [], steps: [], tags: [], emoji: '',
  photos: photo ? [{ id: photo, kind: 'plat' }] : [], notes: '', source: '', favorite: false, rating: 0, createdAt: 0, updatedAt
});
const image = text => new Blob([text], { type: 'image/webp' });

test('recipes and photos reach the other device intact', async () => {
  fakeGitHub();
  const pc = fakeDevice(recipe('a', 5, 'p1'), recipe('b', 1)), phone = fakeDevice(recipe('a', 1), recipe('b', 1), recipe('c', 2));
  pc.photos.set('p1', image('\xffbytes'));
  await sync(pc, 'k'); await sync(phone, 'k'); await sync(pc, 'k');
  assert.deepEqual(phone.recipes().get('a'), recipe('a', 5, 'p1'));
  assert.equal(await phone.photos.get('p1').text(), '\xffbytes');
  assert.equal(phone.photos.get('p1').type, 'image/webp');
  assert.ok(pc.recipes().has('c'));
});
test('the shopping list and the menu travel, with ticks and deletions', async () => {
  const g = fakeGitHub(), pc = fakeDevice(recipe('a', 5)), phone = fakeDevice(), now = Date.now();
  const item = (id, updatedAt, more) => ({ id, text: id, recipeId: '', recipe: '', done: false, updatedAt, ...more });
  pc.saveList('shopping', [item('pa', now), item('ous', now)]);
  await sync(pc, 'k'); await sync(phone, 'k');
  phone.saveList('shopping', [item('pa', now + 1, { done: true }), { id: 'ous', deleted: true, updatedAt: now + 1 }]);
  pc.saveList('shopping', [...pc.list('shopping'), item('llet', now)]);
  pc.saveList('menu', [{ ...newEntry('2026-12-28', { id: 'a', name: 'a' }, 1.5), note: 'menys sal' }]);
  await sync(phone, 'k');
  const seen = await sync(pc, 'k');
  await sync(phone, 'k');
  assert.deepEqual(pc.list('shopping').map(x => [x.id, !!x.done, !!x.deleted]), [['pa', true, false], ['ous', false, true], ['llet', false, false]]);
  assert.deepEqual(phone.list('shopping'), pc.list('shopping'));
  assert.equal(phone.list('menu')[0].note, 'menys sal');
  assert.deepEqual(phone.list('menu'), pc.list('menu'));
  g.requests = 0;
  assert.equal(await sync(pc, 'k', seen), seen);
  assert.equal(g.requests, 1);
});
test('one request when nothing has changed, and nothing is committed', async () => {
  const g = fakeGitHub(), pc = fakeDevice(recipe('a', 5));
  const seen = await sync(pc, 'k'), head = g.head;
  g.requests = 0;
  assert.equal(await sync(pc, 'k', seen), seen);
  assert.equal(g.requests, 1);
  await sync(pc, 'k');
  assert.equal(g.head, head);
});
test('deletions travel, and the photo stays in the repository', async () => {
  const g = fakeGitHub(), pc = fakeDevice(recipe('a', 5, 'p1')), phone = fakeDevice();
  pc.photos.set('p1', image('x'));
  await sync(pc, 'k'); await sync(phone, 'k');
  phone.recipes().set('a', { id: 'a', deleted: true, updatedAt: 9 });
  await sync(phone, 'k'); await sync(pc, 'k');
  assert.equal(pc.recipes().get('a').deleted, true);
  assert.ok(g.files()['fotos/p1.webp']);
});
test('two devices saving at once lose nothing', async () => {
  const g = fakeGitHub(), pc = fakeDevice(recipe('a', 5)), phone = fakeDevice(recipe('b', 5));
  g.onPatch = () => sync(phone, 'k');
  await sync(pc, 'k'); await sync(phone, 'k');
  assert.deepEqual([...pc.recipes().keys()].sort(), ['a', 'b']);
  assert.deepEqual([...phone.recipes().keys()].sort(), ['a', 'b']);
});
test('an edit made during a sync is sent by the next one', async () => {
  const g = fakeGitHub(), pc = fakeDevice(recipe('a', 5)), phone = fakeDevice();
  g.onPatch = () => { pc.recipes().set('a', recipe('a', 8, null, 'nou')); };
  const seen = await sync(pc, 'k');
  await sync(pc, 'k', seen); await sync(phone, 'k');
  assert.equal(phone.recipes().get('a').name, 'nou');
});
test('an interrupted photo download is finished later', async () => {
  const g = fakeGitHub(), pc = fakeDevice(recipe('a', 5, 'p1')), phone = fakeDevice();
  pc.photos.set('p1', image('x'));
  await sync(pc, 'k');
  const photo = g.files()['fotos/p1.webp'];
  g.fail = (m, url) => { if (url.endsWith(photo)) throw new TypeError('network'); };
  await assert.rejects(sync(phone, 'k'), { kind: 'offline' });
  g.fail = null;
  await sync(phone, 'k');
  assert.equal(await phone.photos.get('p1').text(), 'x');
});
test('a damaged file in the repository is never overwritten', async () => {
  const g = fakeGitHub(), pc = fakeDevice(recipe('a', 5));
  await sync(pc, 'k');
  const head = g.head;
  g.objects.set(g.files()['receptes.json'], new TextEncoder().encode('{'));
  await assert.rejects(sync(fakeDevice(recipe('b', 1)), 'k'));
  assert.equal(g.head, head);
});
test('names each failure', async () => {
  const g = fakeGitHub(), pc = fakeDevice(recipe('a', 5));
  for (const [status, headers, kind] of [[401, {}, 'key'], [403, {}, 'access'], [404, {}, 'access'], [403, { 'retry-after': '60' }, 'busy'], [502, {}, 'busy']]) {
    g.fail = () => new Response('{}', { status, headers });
    await assert.rejects(sync(pc, 'k'), err => err instanceof SyncError && err.kind === kind);
  }
});
test('accepts only keys limited to chosen repositories', () => {
  assert.equal(isKey('github_pat_11AB_cd'), true);
  assert.equal(isKey('ghp_abc'), false);
});

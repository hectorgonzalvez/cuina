// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { scaleIngredient, findDurations, normalizeRecipe, mergeRecipes, queryRecipes, splitLines, suggestTags, tagsOf } from '../js/recipe.js';
import { readZip, writeZip } from '../js/zip.js';
import { buildBackup, readBackup } from '../js/backup.js';

const scaled = (t, f) => { const s = scaleIngredient(t, f); return s.before + s.qty + s.after; };
const legacy = (o = {}) => ({ id: 'a1', name: 'Sopa', type: 'primeres', timeMin: 30, ingredients: ['sal'], steps: ['Bull'], tags: [], date: { seconds: 100 }, ...o });

test('scales quantities', () => {
  for (const [text, f, want] of [
    ['400 g de cigrons', 2, '800 g de cigrons'], ['1 ou', 0.5, '½ ou'], ['1/2 culleradeta sal', 2, '1 culleradeta sal'],
    ['1 i ¾ culleradetes de chía', 2, '3½ culleradetes de chía'], ['1½ llima', 2, '3 llima'], ['150-200 ml de brou', 2, '300-400 ml de brou'],
    ['4–8 ous', 0.5, '2–4 ous'], ['1.25 litres de brou', 2, '2,5 litres de brou'], ['Ous: 4', 1.5, 'Ous: 6'],
    ["Suc d'1 llimó", 2, 'Suc de 2 llimó'], ['2 llesques de pa', 2, '4 llesques de pa'], ['Oli i sal', 3, 'Oli i sal'],
    ['1 kg de sardines', 0.25, '0,25 kg de sardines']
  ]) assert.equal(scaled(text, f), want);
});
test('unscaled text is left exactly as written', () => {
  assert.equal(scaled('1.25 litres de brou', 1), '1.25 litres de brou');
  assert.equal(scaled("El suc d'½ llima", 1), "El suc d'½ llima");
});
test('flags figures it cannot scale', () => {
  assert.equal(scaleIngredient('2 creïlles (400 g)', 2).check, true);
  assert.equal(scaleIngredient('Mitja a 1 culleradeta', 2).check, true);
  assert.equal(scaleIngredient('400 g de cigrons', 2).check, false);
  assert.equal(scaleIngredient('2 creïlles (400 g)', 1).check, false);
});
test('finds durations', () => {
  assert.deepEqual(findDurations('Cuina 8-10 minuts i reposa 1 hora'), [600, 3600]);
  assert.deepEqual(findDurations('3 o 4 minuts; bull 30 segons'), [240, 30]);
  assert.deepEqual(findDurations('Forn a 180 °C amb 3 làmines, 2 herbes'), []);
  assert.deepEqual(findDurations('Reposa mitja hora'), [1800]);
});
test('converts recipes from the old app', () => {
  const r = normalizeRecipe(legacy({ name: '🌿 Crema d’api (4–6 persones)', timeMin: '10+20', emoji: '🥣', authorName: 'X' }));
  assert.deepEqual([r.name, r.emoji, r.servings, r.prep, r.cook, r.updatedAt], ['Crema d’api', '🌿', 4, 10, 20, 100000]);
  assert.equal('authorName' in r, false);
  assert.equal(normalizeRecipe(legacy({ timeMin: null })).cook, null);
  assert.equal(normalizeRecipe(legacy({ id: '"><img>' })), null);
});
test('quick tag follows the time', () => {
  assert.deepEqual(tagsOf(normalizeRecipe(legacy())), ['ràpid']);
  assert.deepEqual(tagsOf(normalizeRecipe(legacy({ timeMin: 90, tags: ['ràpid', 'sopa'] }))), ['sopa']);
});
test('newest edit wins and local deletions are reported', () => {
  const r = (id, updatedAt, x = {}) => ({ id, updatedAt, ...x });
  const local = new Map([r('a', 5), r('b', 1), r('c', 9, { deleted: true }), r('d', 1)].map(x => [x.id, x]));
  const m = mergeRecipes(local, [r('a', 3), r('b', 2), r('c', 4), r('d', 2, { deleted: true }), r('e', 1)]);
  assert.deepEqual(m.write.map(x => x.id), ['b', 'd', 'e']);
  assert.deepEqual([m.added, m.updated, m.deleted, m.same, m.buried.length], [1, 1, 1, 1, 1]);
});
test('search ignores accents and puts name matches first', () => {
  const a = normalizeRecipe(legacy({ id: 'a', name: 'Amanida', ingredients: ['cigrons'] }));
  const b = normalizeRecipe(legacy({ id: 'b', name: 'Cigrons amb xoriço' }));
  assert.deepEqual(queryRecipes([a, b], { q: 'CIGRÓNS' }).map(r => r.id), ['b', 'a']);
});
test('splits pasted lines but keeps quantities', () =>
  assert.deepEqual(splitLines('1. Pela\n\n- 2 ous\n2 cebes'), ['Pela', '2 ous', '2 cebes']));
test('backup round trip keeps recipes and photos', async () => {
  const r = { ...normalizeRecipe(legacy()), photos: [{ id: 'p1', kind: 'plat' }], steps: [{ text: 'Bull', photo: 'p2' }] };
  const gone = { id: 'z', deleted: true, updatedAt: 3 };
  const blobs = { p1: new Blob(['foto'], { type: 'image/webp' }), p2: new Blob(['pas'], { type: 'image/jpeg' }) };
  const { blob } = await buildBackup([r, gone], [], async id => blobs[id]);
  const back = await readBackup(blob);
  assert.deepEqual(back.recipes, [r, gone]);
  assert.deepEqual(await Promise.all(back.photos.map(async p => [p.id, p.blob.type, await p.blob.text()])),
    [['p1', 'image/webp', 'foto'], ['p2', 'image/jpeg', 'pas']]);
});
test('damaged backup is rejected', async () => {
  const bytes = new Uint8Array(await writeZip([{ name: 'a.txt', bytes: new TextEncoder().encode('hola') }]).arrayBuffer());
  bytes[36] ^= 1;
  await assert.rejects(readZip(bytes.buffer), /damaged/);
});

test('suggestTags completes the tag being typed with the ones in use', () => {
  const recipes = [['vegetarià', 'forn'], ['forn', 'ràpid'], ['festa de nadal']].map(tags => ({ tags }));
  assert.deepEqual(suggestTags('', recipes).tags, ['forn', 'festa de nadal', 'vegetarià']);
  assert.deepEqual(suggestTags('forn, Vegetaria', recipes), { done: ['forn'], partial: 'vegetaria', tags: ['vegetarià'] });
  assert.deepEqual(suggestTags('nad', recipes).tags, ['festa de nadal']);
  assert.deepEqual(suggestTags('forn', recipes), { done: ['forn'], partial: '', tags: ['festa de nadal', 'vegetarià'] });
  assert.deepEqual(suggestTags('nova', recipes).tags, []);
});

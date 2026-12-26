// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanItems, deleteItem, editItem, groupItems, mergeItems, newItem, readItem, scaledText } from '../js/shopping.js';

const rows = (...texts) => groupItems(texts.map(t => newItem(t))).map(r => r.items.length > 1 ? `${r.name}: ${r.total}` : r.items[0].text);

test('adds the same ingredient when the unit allows it', () => {
  assert.deepEqual(rows('2 cebes', '1 ceba, picada'), ['Cebes: 3']);
  assert.deepEqual(rows("800 g d'arròs", '0,5 kg de arròs'), ['Arròs: 1,3 kg']);
  assert.deepEqual(rows("2 grans d'all", "1 gra d'all", 'Alls: 2 dents, picats'), ['All: 3 grans + 2 dents']);
  assert.deepEqual(rows('1 cullerada de mel', '1 cullerada de mel'), ['Mel: 2 cullerades']);
  assert.deepEqual(rows('mitja ceba', 'una ceba'), ['Ceba: 1½']);
  assert.deepEqual(rows('200 ml de llet', '1 litre de llet'), ['Llet: 1,2 l']);
  assert.deepEqual(rows("Oli d'oliva verge extra", "2 cullerades d'oli d’oliva"), ["Oli d’oliva: 2 cullerades"]);
});
test('keeps apart what is not clearly the same', () => {
  assert.equal(rows('200 g de formatge feta', '100 g de formatge ratllat').length, 2);
  assert.equal(rows('1 cullerada petita de sal', '1 cullerada de sal')[0], 'Sal: 1 cullerada petita + 1 cullerada');
  assert.equal(rows('Suc de ½ llima', '1 llima').length, 2);
  assert.deepEqual(rows('sal', 'Sal'), ['Sal: ']);
});
test('a single item keeps its text, and bought items go apart', () => {
  assert.deepEqual(rows('250 g de xoriço fresc (o sec)'), ['250 g de xoriço fresc (o sec)']);
  const a = newItem('1 ou'), b = editItem(newItem('2 ous'), { done: true });
  assert.deepEqual(groupItems([a, b, deleteItem(newItem('3 ous'))]).map(r => r.done), [false, true]);
});
test('reads any line without losing its name', () => {
  for (const t of ['7', ':', '100 g', '½', 'Per a servir: pa', "d'all"]) assert.ok(readItem(t).name, t);
});
test('scaled text', () => assert.equal(scaledText('400 g de cigrons', 1.5), '600 g de cigrons'));
test('newest edit wins, also over a faster clock', () => {
  const old = { ...newItem('pa'), updatedAt: Date.now() + 60000 }, done = editItem(old, { done: true });
  assert.ok(done.updatedAt > old.updatedAt);
  assert.equal(mergeItems([old], [done])[0].done, true);
  assert.equal(mergeItems([done], [old])[0].done, true);
  assert.equal(mergeItems([done], [deleteItem(done)])[0].deleted, true);
});
test('cleans what comes from a file', () => {
  assert.deepEqual(cleanItems([null, { id: '<b>' }, { id: 'a', text: ' ' }, { id: 'b', deleted: true, updatedAt: 1 }, { id: 'c', text: ' pa ', extra: 1 }]),
    [{ id: 'c', text: 'pa', recipeId: '', recipe: '', done: false, updatedAt: 0 }]);
  assert.deepEqual(cleanItems('x'), []);
});

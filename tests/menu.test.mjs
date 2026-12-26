// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBackup, readBackup } from '../js/backup.js';
import { addDays, cleanMenu, daysBetween, diaryOf, isDay, lastCooked, mondayOf, newEntry } from '../js/menu.js';
import { queryRecipes } from '../js/recipe.js';
import { sectionOf } from '../js/sections.js';
import { readShared } from '../js/share.js';
import { groupItems, newItem } from '../js/shopping.js';
import { guessRecipe } from '../js/words.js';

const recipe = (id, name, ...ingredients) => ({ id, name, ingredients, tags: [], updatedAt: 0 });

test('days', () => {
  assert.equal(addDays('2026-12-28', 7), '2027-01-04');
  assert.equal(mondayOf('2026-12-27'), '2026-12-21');
  assert.equal(mondayOf('2026-12-28'), '2026-12-28');
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2); // the clock changes in between
  assert.equal(isDay('2026-02-30'), false);
});
test('diary and forgotten recipes', () => {
  const cooked = (day, id) => ({ ...newEntry(day, { id, name: id }), cooked: true });
  const menu = [cooked('2026-05-01', 'a'), cooked('2026-09-01', 'a'), cooked('2026-06-01', 'b'), newEntry('2026-12-30', { id: 'c', name: 'c' })];
  assert.deepEqual(diaryOf(menu, 'a').map(e => e.day), ['2026-09-01', '2026-05-01']);
  const list = [recipe('a', 'A'), recipe('b', 'B'), recipe('c', 'C')];
  assert.deepEqual(queryRecipes(list, { sort: 'forgotten' }, lastCooked(menu)).map(r => r.id), ['b', 'a', 'c']);
});
test('cleans what comes from a file', () => {
  assert.deepEqual(cleanMenu([{ id: 'a', name: 'x', day: 'demà' }, { id: 'b', name: ' Sopa ', day: '2026-12-28', factor: -1, extra: 1, updatedAt: 3 }]),
    [{ id: 'b', day: '2026-12-28', recipeId: '', name: 'Sopa', factor: 1, listed: false, cooked: false, note: '', updatedAt: 3 }]);
});
test('the menu goes in the backup', async () => {
  const entry = { ...newEntry('2026-12-28', { id: 'a', name: 'Arròs' }), cooked: true, note: 'menys sal' };
  const { blob } = await buildBackup([], [entry], async () => null);
  assert.deepEqual((await readBackup(blob)).menu, [entry]);
});
test('local names find the same recipes', () => {
  const list = [recipe('a', 'Arròs', '2 tomaques'), recipe('b', 'Salsa de tomàquet'), recipe('c', 'Truita', '1 berenjena'), recipe('d', 'Sopa', 'suc de llimona')];
  const find = q => queryRecipes(list, { q }).map(r => r.id);
  assert.deepEqual(find('tomata'), ['b', 'a']);
  assert.deepEqual(find('tomaq'), ['b', 'a']);
  assert.deepEqual(find('albergínia'), ['c']);
  assert.deepEqual(find('limón'), ['d']);
  assert.deepEqual(find('arros tomate'), ['a']);
});
test('local names add up, but the spice is not the vegetable', () => {
  const rows = (...t) => groupItems(t.map(x => newItem(x))).map(g => g.total);
  assert.deepEqual(rows('2 tomates', '1 tomàquet', '3 tomaques'), ['6']);
  assert.deepEqual(rows('1 pebrot vermell', '2 pebreres roges', '1 pimiento rojo'), ['4']);
  assert.deepEqual(rows('1 llimó', '2 llimones'), ['3']);
  assert.deepEqual(rows('1 ou', '2 ous'), ['3']);
  assert.equal(rows('1 pimiento', '1 cucharada de pimentón', '1 culleradeta de pebre').length, 3);
  assert.equal(rows('1 carabassa', '1 carabassí').length, 2);
});
test('sections of the shop', () => {
  for (const [name, section] of Object.entries({
    'pit de pollastre': 'carn', 'brou de pollastre': 'rebost', 'suc de llimó': 'verdura', 'all en pols': 'rebost', 'formatge ratllat': 'lactics', 'pa ratllat': 'rebost',
    'rovells d\'ou': 'lactics', 'mongetes tendres': 'verdura', 'vi blanc': 'begudes', 'pebre roig': 'rebost', 'pimentó roig': 'verdura', 'paper de forn': 'altres'
  })) assert.equal(sectionOf(name), section, name);
  assert.equal(sectionOf('tonyina', 'llauna'), 'rebost');
  assert.equal(sectionOf('Làmines per a lassanya'), 'rebost');
  assert.equal(groupItems([newItem('1 culleradeta de pimentó dolç')])[0].section, 'rebost');
});
test('photos are matched by file name only when it is clear', () => {
  const list = [recipe('a', 'Pollastre a la taronja'), recipe('b', 'Truita de creïlles'), recipe('c', 'Truita de carabassí'), recipe('d', 'Pollastre al forn')];
  assert.equal(guessRecipe('pollastre-taronja.jpeg', list).id, 'a');
  assert.equal(guessRecipe('Truita_creilles (1).jpg', list).id, 'b');
  for (const name of ['truita.jpg', 'pollastre.png', 'IMG_20240102_1234.jpg', '1.jpg']) assert.equal(guessRecipe(name, list), null, name);
});
test('shared text', () => {
  const q = o => `?${new URLSearchParams(o)}`;
  assert.equal(readShared(''), null);
  assert.deepEqual(readShared(q({ title: 'Sopa', text: '"1 ceba\nBull-la"\n https://a.cat/x#:~:text=1' })), { title: 'Sopa', text: '1 ceba\nBull-la', url: 'https://a.cat/x' });
  assert.deepEqual(readShared(q({ text: 'https://a.cat/x' })), { title: '', text: '', url: 'https://a.cat/x' });
});

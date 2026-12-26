// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMinutes, parseRecipe } from '../js/parse.js';
import { findDurations } from '../js/recipe.js';

test('recipe with headings', () => {
  const r = parseRecipe(`🍲 Arròs al forn (4 persones)

Un clàssic de diumenge.
Temps de preparació: 20 min
Temps de cocció: 1 h 10 min
Dificultat: fàcil

Ingredients:
- 400 g d'arròs
- 1,5 litres de brou
- sal

Elaboració
1. Sofregiu la carn.
2. Afegiu l'arròs i el brou.

Consells
Millor en cassola de fang.
https://exemple.com/arros`);
  assert.deepEqual(r, {
    name: 'Arròs al forn', type: null, prep: 20, cook: 70, servings: 4, emoji: '🍲', tags: [], source: 'https://exemple.com/arros',
    ingredients: ["400 g d'arròs", '1,5 litres de brou', 'sal'], steps: ['Sofregiu la carn.', "Afegiu l'arròs i el brou."],
    notes: 'Un clàssic de diumenge.\nDificultat: fàcil\nMillor en cassola de fang.'
  });
});
test('Spanish web page, with amounts and labels on their own lines', () => {
  const r = parseRecipe(`TORTILLA DE PATATAS
Tiempo total
45 minutos
Raciones
4
INGREDIENTES PARA 4 PERSONAS
500 g
patatas
6 huevos
Para la salsa
1 diente de ajo
MODO DE PREPARACIÓN
Paso 1
Pela las patatas y córtalas
en láminas finas.
Paso 2
Bate los huevos.`);
  assert.deepEqual([r.name, r.prep, r.cook, r.servings], ['Tortilla de patatas', null, 45, 4]);
  assert.deepEqual(r.ingredients, ['500 g patatas', '6 huevos', 'Para la salsa:', '1 diente de ajo']);
  assert.deepEqual(r.steps, ['Pela las patatas y córtalas en láminas finas.', 'Bate los huevos.']);
});
test('message without headings', () => {
  const r = parseRecipe(`Coca de llanda
45 min · 8 racions
3 ous
250 g de sucre
ratlladura de llima
Bat els ous amb el sucre fins que blanquegen.
Enforna a 180 graus durant 35 minuts.`);
  assert.deepEqual([r.name, r.cook, r.servings, r.notes], ['Coca de llanda', 45, 8, '']);
  assert.deepEqual(r.ingredients, ['3 ous', '250 g de sucre', 'ratlladura de llima']);
  assert.equal(r.steps.length, 2);
});
test('everything in running text', () => {
  const r = parseRecipe(`Allioli
Ingredients: 2 grans d'all, 1,5 dl d'oli (d'oliva, suau), sal.
Preparació: Pica els alls. Afig l'oli a poc a poc. Rectifica de sal.`);
  assert.deepEqual(r.ingredients, ["2 grans d'all", "1,5 dl d'oli (d'oliva, suau)", 'sal']);
  assert.deepEqual(r.steps, ['Pica els alls.', "Afig l'oli a poc a poc.", 'Rectifica de sal.']);
});
test('"Preparació" can be a time or a heading', () => {
  const r = parseRecipe('Sopa\nPreparació: 10 min\nCocció: 20 min\nIngredients\n1 ceba\nPreparació\nPer al brou:\nBull la ceba.');
  assert.deepEqual([r.prep, r.cook, r.steps], [10, 20, ['Per al brou: Bull la ceba.']]);
});
test('text that is not a recipe goes to the notes', () => {
  const r = parseRecipe(`${'Una frase molt llarga que no és cap títol ni cap ingredient, només una explicació. '.repeat(2)}`);
  assert.deepEqual([r.name, r.ingredients, r.steps], ['', [], []]);
  assert.match(r.notes, /^Una frase/);
  assert.equal(parseRecipe('').name, '');
});
test('reads times', () => {
  for (const [text, want] of [['1 h 30 min', 90], ['1h30', 90], ['mitja hora', 30], ['1 hora i mitja', 90], ['30-40 minuts', 40], ['1,5 hores', 90], ['molt', null]])
    assert.equal(parseMinutes(text), want, text);
});
test('timers understand Spanish too', () =>
  assert.deepEqual(findDurations('Cuece 10 minutos, reposa 2 horas y media hora más'), [600, 7200, 1800]));

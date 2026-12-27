// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanCooking, cleanTimers, groupCooking, moveTo, timerKey } from '../js/cooking.js';

const NOW = 1e12, DAY = 86400000;
const entry = (id, step = 0, alone = false) => ({ id, step, alone, amount: null, checked: [], updatedAt: NOW });
const timer = (id, step, left) => ({ key: timerKey(id, step, 60), label: '', end: NOW + left, rung: 0 });
const groups = (list, timers) => { const g = groupCooking(list, timers, NOW); return [g.hands, g.waiting].map(x => x.map(y => y.entry.id)); };

test('a step waits while its timer runs or if it is left on its own', () => {
  assert.deepEqual(groups([entry('a'), entry('b'), entry('c', 0, true), entry('d')], [timer('b', 0, 5000), timer('d', 0, 1000)]), [['a'], ['d', 'b', 'c']]);
});
test('a timer of an earlier step does not make the current one wait', () => {
  assert.deepEqual(groups([entry('a', 2)], [timer('a', 1, 5000)]), [['a'], []]);
});
test('a timer that ends asks for attention, even if the step was left on its own', () => {
  assert.deepEqual(groups([entry('a', 1, true)], [timer('a', 0, 0)]), [['a'], []]);
});
test('changing step needs hands again', () => {
  assert.equal(moveTo(entry('a', 1, true), 2).alone, false);
  assert.equal(moveTo(entry('a', 1, true), 1).alone, true);
});
test('cleans what was stored', () => {
  assert.deepEqual(cleanCooking([null, { id: 'a', step: -1, amount: 'x', checked: [1, 'b'], updatedAt: NOW }, entry('a', 3), { id: 'b', updatedAt: NOW - 8 * DAY }, { id: '<', updatedAt: NOW }], NOW), [{ ...entry('a'), checked: [1] }]);
  assert.deepEqual(cleanCooking('x'), []);
  const timers = cleanTimers([timer('a', 0, 5000), timer('b', 0, -300000), timer('c', 0, -DAY), { key: '"><', end: NOW }], NOW);
  assert.deepEqual(timers.map(t => [t.key, t.rung]), [['a/0/60', 0], ['b/0/60', 20]]);
});

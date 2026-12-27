// Recipes being cooked at the same time: no DOM and no storage, so it can be tested with Node.
// Each one is { id, step, alone, amount, checked, updatedAt }: `step` counts from 0, and `alone`
// means that the cook has said that this step needs no hands.

import { isId } from './recipe.js';

const KEEP = 7 * 86400000;  // forgotten ones go away
const TIMER_KEEP = 43200000;
const count = v => Number.isInteger(v) && v >= 0;

export function cleanCooking(list, now = Date.now()) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter(e => isId(e?.id) && now - e.updatedAt < KEEP && !seen.has(e.id) && seen.add(e.id)).map(e => ({
    id: e.id, step: count(e.step) ? e.step : 0, alone: !!e.alone, amount: e.amount > 0 && e.amount <= 100 ? Number(e.amount) : null,
    checked: Array.isArray(e.checked) ? e.checked.filter(count) : [], updatedAt: e.updatedAt
  }));
}

// Another step needs hands again
export const moveTo = (entry, step, now = Date.now()) => ({ ...entry, step, alone: entry.alone && entry.step === step, updatedAt: now });

// ── Timers: { key, label, end, rung } ────────────────────────────────────────
export const timerKey = (id, step, secs) => `${id}/${step}/${secs}`;
export function readTimerKey(key) {
  const [id, step, secs] = key.split('/');
  return { id, step: Number(step), secs: Number(secs) };
}
export const cleanTimers = (list, now = Date.now()) => (Array.isArray(list) ? list : [])
  .filter(t => /^[\w-]{1,64}\/\d+\/\d+$/.test(t?.key) && Number.isFinite(t.end) && now - t.end < TIMER_KEEP)
  // One that ended a while ago is shown, but it no longer rings
  .map(t => ({ key: t.key, label: String(t.label || ''), end: t.end, rung: now - t.end > 60000 ? 20 : 0 }));

// What needs hands now, and what cooks on its own, the soonest to end first.
// A timer that has ended always asks for attention.
export function groupCooking(list, timers, now = Date.now()) {
  const hands = [], waiting = [];
  for (const entry of list) {
    const own = timers.filter(t => readTimerKey(t.key).id === entry.id).sort((a, b) => a.end - b.end);
    const ended = own.some(t => t.end <= now), counting = own.some(t => t.end > now && readTimerKey(t.key).step === entry.step);
    (!ended && (entry.alone || counting) ? waiting : hands).push({ entry, timers: own });
  }
  const end = x => x.timers[0]?.end ?? Infinity;
  waiting.sort((a, b) => end(a) === end(b) ? 0 : end(a) - end(b));
  return { hands, waiting };
}

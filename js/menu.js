// Weekly menu and cooking diary: no DOM and no storage, so it can be tested with Node.
// Both are the same list. A planned dish becomes part of the diary when it is cooked:
// { id, day, recipeId, name, factor, listed, cooked, note, updatedAt }, or { id, deleted, updatedAt }.

import { cleanLine, isId, newId } from './recipe.js';
import { cleanList } from './shopping.js';

// ── Days, as "2026-12-28" in local time ──────────────────────────────────────
const pad = x => String(x).padStart(2, '0');
export const dayOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toDate = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
export const isDay = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && dayOf(toDate(v)) === v;
export const today = () => dayOf(new Date());
export function addDays(day, n) { const d = toDate(day); d.setDate(d.getDate() + n); return dayOf(d); }
export const mondayOf = day => addDays(day, -((toDate(day).getDay() + 6) % 7));
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);

// ── Entries ──────────────────────────────────────────────────────────────────
function normalizeEntry(raw) {
  if (!raw || !isId(raw.id)) return null;
  const updatedAt = Number(raw.updatedAt) || 0, name = cleanLine(raw.name), factor = Number(raw.factor);
  if (raw.deleted) return { id: raw.id, deleted: true, updatedAt };
  if (!name || !isDay(raw.day)) return null;
  return {
    id: raw.id, day: raw.day, recipeId: isId(raw.recipeId) ? raw.recipeId : '', name, factor: factor > 0 && factor <= 100 ? factor : 1,
    listed: !!raw.listed, cooked: !!raw.cooked, note: String(raw.note || '').trim(), updatedAt
  };
}
export const cleanMenu = (list, now) => cleanList(list, normalizeEntry, now);

// `recipe` can be just { name }, for a dish without a recipe
export const newEntry = (day, recipe, factor = 1) => ({
  id: newId(), day, recipeId: recipe.id || '', name: cleanLine(recipe.name), factor, listed: false, cooked: false, note: '', updatedAt: Date.now()
});

// Times a recipe has been cooked, latest first
export const diaryOf = (menu, recipeId) => menu.filter(e => e.cooked && e.recipeId === recipeId).sort((a, b) => b.day.localeCompare(a.day));
export function lastCooked(menu) {
  const last = new Map();
  for (const e of menu) if (e.cooked && e.recipeId && !(last.get(e.recipeId) >= e.day)) last.set(e.recipeId, e.day);
  return last;
}

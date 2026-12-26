// Pure recipe logic: no DOM and no storage, so it can be tested with Node.

import { fold, matcher, searchable } from './words.js';

export { fold };
export const TYPES = ['primeres', 'segones', 'postres', 'beures', 'altres'];
export const PHOTO_KINDS = ['plat', 'ingredients', 'pagina'];
const QUICK_TAG = 'ràpid';
const QUICK_MAX = 45;
const DEFAULT_EMOJI = '🍴';

export const newId = () => crypto.randomUUID();
export const isId = v => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);
export const cleanLine = s => String(s || '').replace(/\s+/g, ' ').trim();

// Splits pasted text into lines, dropping bullets and "1." numbering
export const splitLines = text => String(text || '').split(/\r?\n/)
  .map(l => cleanLine(l).replace(/^(?:[-•*·–]\s+|\d{1,2}[.)]\s+)/, '')).filter(Boolean);

export const minutes = v => int(v, 100000);
export const totalTime = r => (r.prep || 0) + (r.cook || 0) || null;
export function fmtMin(m) {
  if (!m) return '';
  const h = Math.floor(m / 60), rest = m % 60;
  return h ? `${h} h${rest ? ` ${rest} min` : ''}` : `${m} min`;
}
export function fmtClock(s) {
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

// "ràpid" follows the time, so it is worked out here instead of being stored
export function tagsOf(r) {
  const total = totalTime(r), rest = r.tags.filter(x => x !== QUICK_TAG);
  const quick = total ? total <= QUICK_MAX : r.tags.includes(QUICK_TAG);
  return quick ? [QUICK_TAG, ...rest] : rest;
}
export const parseTags = text => [...new Set(String(text || '').split(',').map(x => cleanLine(x).toLowerCase()).filter(Boolean))];

// Completes the tag being typed (the text after the last comma) with the ones already in use,
// the most used first. `done` are the tags before it; `partial` is what is left to complete.
export function suggestTags(text, recipes, limit = 8) {
  const parts = String(text || '').split(',');
  let partial = cleanLine(parts.pop()).toLowerCase();
  const counts = new Map();
  recipes.flatMap(r => r.tags).forEach(t => { if (t !== QUICK_TAG) counts.set(t, (counts.get(t) || 0) + 1); });
  // A tag written in full is finished: what follows is a new one
  if (counts.has(partial)) { parts.push(partial); partial = ''; }
  const done = parseTags(parts.join(',')), start = ` ${fold(partial)}`;
  const tags = [...counts.keys()].filter(t => !done.includes(t) && ` ${fold(t)}`.includes(start))
    .sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b, 'ca')).slice(0, limit);
  return { done, partial, tags };
}

export const coverOf = r => r.photos.find(p => p.kind === 'plat')?.id || null;
export const photoIds = r => [...r.photos.map(p => p.id), ...r.steps.map(s => s.photo).filter(Boolean)];

// ── Quantities ───────────────────────────────────────────────────────────────
const FRAC = { '¼': 1 / 4, '⅓': 1 / 3, '½': 1 / 2, '⅔': 2 / 3, '¾': 3 / 4 };
const F = '[¼⅓½⅔¾]';
export const NUM = `(?:\\d+\\s*(?:i\\s+)?${F}|\\d+\\s+(?:i\\s+)?\\d\\/\\d|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?|${F})`;
export const UNIT = '(?:kg|grams?|gr?|ml|cl|dl|litres?|l|cullerad(?:a|es)|cullerad?et(?:a|es)|tass(?:a|es)|gots?)';
const QTY = new RegExp(`(${NUM})(?:(\\s*(?:-|–|a|o)\\s*)(${NUM}))?(?![\\d%])(\\s*${UNIT}(?!\\p{L}))?`, 'u');
const HALF_WORD = /^mi(tja|g)\b/i;

function toNumber(s) {
  let v = 0;
  for (const part of s.replace(/\si\s/, ' ').replace(new RegExp(F), ' $&').trim().split(/\s+/)) {
    if (part in FRAC) v += FRAC[part];
    else if (part.includes('/')) { const [a, b] = part.split('/'); v += a / b; }
    else v += Number(part.replace(',', '.'));
  }
  return v;
}
export function fmtNumber(v, unit) {
  if (/^(kg|l|litres?|dl|cl)$/.test(unit)) return String(Math.round(v * 100) / 100).replace('.', ',');
  if (v >= 100) return String(Math.round(v / 5) * 5);
  if (v >= 10 || /^(g|gr|grams?|ml)$/.test(unit)) return String(Math.max(1, Math.round(v)));
  const whole = Math.floor(v), rest = v - whole;
  const [sign, near] = [['', 0], ...Object.entries(FRAC), ['', 1]].reduce((a, b) => Math.abs(b[1] - rest) < Math.abs(a[1] - rest) ? b : a);
  if (!whole && near === 0) return String(Math.max(0.05, Math.round(v * 20) / 20)).replace('.', ',');
  return near === 1 ? String(whole + 1) : `${whole || ''}${sign}`;
}

// The main quantity of an ingredient as a number. A range gives its upper end.
export function readQuantity(text) {
  const m = HALF_WORD.test(text) ? null : QTY.exec(text);
  if (!m) return { before: '', value: null, unit: '', after: text };
  return { before: text.slice(0, m.index), value: toNumber(m[3] || m[1]), unit: (m[4] || '').trim(), after: text.slice(m.index + m[0].length) };
}

// Splits an ingredient around its main quantity and scales it.
// `check` is true when some figure could not be scaled with confidence.
export function scaleIngredient(text, factor = 1) {
  const m = HALF_WORD.test(text) ? null : QTY.exec(text);
  if (!m) return { before: '', qty: '', after: text, check: factor !== 1 && (/\d/.test(text) || HALF_WORD.test(text)) };
  const [all, a, sep, b, unit = ''] = m, u = unit.trim();
  const after = text.slice(m.index + all.length);
  let before = text.slice(0, m.index), qty = all;
  if (factor !== 1) {
    qty = fmtNumber(toNumber(a) * factor, u) + (b ? sep + fmtNumber(toNumber(b) * factor, u) : '') + unit;
    if (!/^1(?!\d)/.test(qty)) before = before.replace(/d['’]$/, 'de ');
  }
  return { before, qty, after, check: factor !== 1 && /[\d¼⅓½⅔¾]/.test(before + after) };
}

// ── Timers ───────────────────────────────────────────────────────────────────
// Durations named in a step, in seconds. A range ("8-10 minuts") gives its upper end.
export function findDurations(text) {
  const out = [];
  const re = /(\d+)(?:\s*(?:-|–|a|o)\s*(\d+))?\s*(minuts?|minutos?|min|hores|horas?|h|segons?|segundos?)(?!\p{L})|(mitja hora|media hora)/giu;
  for (const m of text.matchAll(re)) {
    const unit = m[4] ? 1800 : /^h/i.test(m[3]) ? 3600 : /^m/i.test(m[3]) ? 60 : 1;
    const secs = m[4] ? unit : Number(m[2] || m[1]) * unit;
    if (secs > 0 && secs <= 86400 && !out.includes(secs)) out.push(secs);
  }
  return out;
}

// ── Import ───────────────────────────────────────────────────────────────────
const list = v => Array.isArray(v) ? v : [];
function int(v, max) { const n = Math.round(Number(v)); return n > 0 && n <= max ? n : null; }

// Recipes exported by the old Firebase version (format 2)
function fromLegacy(r) {
  let name = cleanLine(r.name), servings = null, emoji = r.emoji;
  const lead = /^(\p{Extended_Pictographic}️?)\s*/u.exec(name);
  if (lead) { emoji = lead[1]; name = name.slice(lead[0].length); }
  name = name.replace(/\s*\((\d+)(?:\s*[-–]\s*\d+)?\s+persones\)$/, (_, n) => { servings = Number(n); return ''; });
  const [prep, cook] = typeof r.timeMin === 'string' && r.timeMin.includes('+') ? r.timeMin.split('+') : [null, r.timeMin];
  const at = (r.date?.seconds || 0) * 1000;
  return { ...r, name, servings, emoji, prep, cook, photos: [], steps: list(r.steps).map(text => ({ text })), createdAt: at, updatedAt: at };
}

export function cleanEmoji(v) {
  const s = cleanLine(v).slice(0, 16);
  return s !== DEFAULT_EMOJI && /^\p{Extended_Pictographic}/u.test(s) ? s : '';
}

// Rebuilds a recipe field by field, so nothing unexpected gets in from a file
export function normalizeRecipe(raw) {
  if (!raw || !isId(raw.id)) return null;
  if (raw.deleted) return { id: raw.id, deleted: true, updatedAt: Number(raw.updatedAt) || 0 };
  const r = 'timeMin' in raw ? fromLegacy(raw) : raw, name = cleanLine(r.name);
  if (!name) return null;
  return {
    id: r.id, name,
    type: TYPES.includes(r.type) ? r.type : 'altres',
    prep: minutes(r.prep), cook: minutes(r.cook), servings: int(r.servings, 100),
    ingredients: list(r.ingredients).map(cleanLine).filter(Boolean),
    steps: list(r.steps).map(s => ({ text: cleanLine(s?.text), photo: isId(s?.photo) ? s.photo : null })).filter(s => s.text || s.photo),
    tags: parseTags(list(r.tags).join(',')),
    emoji: cleanEmoji(r.emoji),
    photos: list(r.photos).filter(p => isId(p?.id) && PHOTO_KINDS.includes(p.kind)).map(p => ({ id: p.id, kind: p.kind })),
    notes: String(r.notes || '').trim(), source: cleanLine(r.source),
    favorite: !!r.favorite, rating: int(r.rating, 5) || 0,
    createdAt: Number(r.createdAt) || 0, updatedAt: Number(r.updatedAt) || 0
  };
}

// Newest edit of each recipe wins. Recipes deleted here after the backup are
// reported apart, so they can be brought back on request.
export function mergeRecipes(local, incoming) {
  const out = { write: [], added: 0, updated: 0, deleted: 0, same: 0, buried: [] };
  for (const r of incoming) {
    const mine = local.get(r.id);
    if (mine && mine.updatedAt >= r.updatedAt) {
      if (mine.deleted && !r.deleted) out.buried.push(r); else out.same++;
      continue;
    }
    out.write.push(r);
    if (r.deleted) { if (mine && !mine.deleted) out.deleted++; }
    else if (mine && !mine.deleted) out.updated++; else out.added++;
  }
  return out;
}

// ── Search ───────────────────────────────────────────────────────────────────
// `cooked` says the last day each recipe was cooked, for the order that starts with the most forgotten ones
export function queryRecipes(recipes, { q = '', type = '', tag = '', fav = false, sort = 'az' } = {}, cooked = new Map()) {
  const words = q.split(/\s+/).filter(Boolean).map(matcher);
  const scored = [];
  for (const r of recipes) {
    if ((type && r.type !== type) || (fav && !r.favorite) || (tag && !tagsOf(r).includes(tag))) continue;
    const name = searchable(r.name), all = searchable([r.name, ...tagsOf(r), ...r.ingredients].join(' '));
    if (!words.every(matches => matches(all))) continue;
    scored.push([words.every(matches => matches(name)) ? 0 : 1, r]);
  }
  const az = (a, b) => a.name.localeCompare(b.name, 'ca'), day = r => cooked.get(r.id) || '9';   // never cooked: at the end
  const by = sort === 'recent' ? (a, b) => b.updatedAt - a.updatedAt : sort === 'forgotten' ? (a, b) => day(a).localeCompare(day(b)) || az(a, b) : az;
  return scored.sort((a, b) => a[0] - b[0] || by(a[1], b[1])).map(x => x[1]);
}

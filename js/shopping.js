// Shopping list: no DOM and no storage, so it can be tested with Node.
// An item is one line to buy: { id, text, recipeId, recipe, done, updatedAt }, or { id, deleted, updatedAt }.

import { cleanLine, fmtNumber, isId, newId, readQuantity, scaleIngredient } from './recipe.js';
import { SECTIONS, sectionOf } from './sections.js';
import { fold, stem, wordsOf } from './words.js';

const KEEP_DELETED = 90 * 86400000; // long enough for the deletion to reach every device

export function normalizeItem(raw) {
  if (!raw || !isId(raw.id)) return null;
  const updatedAt = Number(raw.updatedAt) || 0;
  if (raw.deleted) return { id: raw.id, deleted: true, updatedAt };
  const text = cleanLine(raw.text);
  return text ? { id: raw.id, text, recipeId: isId(raw.recipeId) ? raw.recipeId : '', recipe: cleanLine(raw.recipe), done: !!raw.done, updatedAt } : null;
}
// Shared with the menu, which is stored and merged in the same way
export const cleanList = (list, normalize, now = Date.now()) => (Array.isArray(list) ? list : []).map(normalize)
  .filter(x => x && !(x.deleted && x.updatedAt < now - KEEP_DELETED));
export const cleanItems = (list, now) => cleanList(list, normalizeItem, now);

// Newest edit of each item wins
export function mergeItems(local, incoming) {
  const all = new Map(local.map(x => [x.id, x]));
  for (const x of incoming) if (!(all.get(x.id)?.updatedAt >= x.updatedAt)) all.set(x.id, x);
  return [...all.values()];
}

// Always later than the previous edit, even if another device's clock runs ahead
export const editItem = (item, changes) => ({ ...item, ...changes, updatedAt: Math.max(Date.now(), item.updatedAt + 1) });
export const deleteItem = item => ({ id: item.id, deleted: true, updatedAt: editItem(item).updatedAt });
export const newItem = (text, recipe) => ({ id: newId(), text: cleanLine(text), recipeId: recipe?.id || '', recipe: recipe?.name || '', done: false, updatedAt: Date.now() });

export const isBuyable = text => !text.endsWith(':');
export function scaledText(text, factor) {
  const q = scaleIngredient(text, factor);
  return q.before + q.qty + q.after;
}

// ── Adding up the same ingredient ────────────────────────────────────────────
const UNITS = {
  g: ['g', 1], gr: ['g', 1], gram: ['g', 1], grams: ['g', 1], gramo: ['g', 1], gramos: ['g', 1], kg: ['g', 1000], kilo: ['g', 1000], kilos: ['g', 1000],
  ml: ['ml', 1], cl: ['ml', 10], dl: ['ml', 100], l: ['ml', 1000], litre: ['ml', 1000], litres: ['ml', 1000], litro: ['ml', 1000], litros: ['ml', 1000]
};
// Things counted instead of weighed: [one, many]
const MEASURES = `gra grans|dent dents|fulla fulles|branca branques|branqueta branquetes|rama rames|rameta rametes|pot pots|llauna llaunes|paquet paquets
|sobre sobres|pastilla pastilles|pessic pessics|grapat grapats|manoll manolls|llesca llesques|tros trossos|barra barres|got gots|tassa tasses|copa copes
|cullerada cullerades|culleradeta culleradetes|manat manats|ram rams|bossa bosses|diente dientes|hoja hojas|lata latas|bote botes|paquete paquetes|puñado puñados|pizca pizcas
|rebanada rebanadas|vaso vasos|taza tazas|cucharada cucharadas|cucharadita cucharaditas`.replace(/\n/g, '').split('|').map(x => x.split(' '));
const measureOf = word => MEASURES.find(m => m.includes(word.toLowerCase().replace('cullarad', 'cullerad'))); // a common misspelling
const WORD_NUMBER = /^(mitja|mig|media|medio|una?)\s+(?=\p{L})/iu;
const SIZE = '(?:\\s+(petit(?:a|es|s)?|xicotet(?:a|es|s)?|sop[ea]r(?:a|es|as)|grans?|pequeñas?|grandes?))?';
const OF = "(?:\\s+del?\\s+|\\s+d['’]\\s*)";

// Ignores accents, plurals and local names: "cebes" and "ceba" give the same key
const keyOf = name => wordsOf(fold(name).replace(/\s+(?:verge|virgen)(?:\s+extra)?$/, '')).join(' ');

// "2 grans d'all" → { name: 'all', value: 2, measure }. Without a clear amount, value is null.
export function readItem(text) {
  const line = cleanLine(text), whole = { name: line, key: keyOf(line) || line, value: null, measure: '' };
  let { before, value, unit, after } = readQuantity(line), name;
  if (value === null) {
    const m = WORD_NUMBER.exec(line);
    if (m) { value = /^una?$/i.test(m[1]) ? 1 : 0.5; after = ` ${line.slice(m[0].length)}`; }
  }
  // "Ous: 4", "Sal: al gust"
  const label = /^([^:\d]+):\s*(.*)$/.exec(value === null ? line : before);
  if (label && !(value !== null && label[2])) name = label[1];
  else if (value === null) return { ...whole, ...named(line) };
  else if (before.trim()) return whole;

  let measure = '';
  const word = unit || new RegExp(`^\\s*(\\p{L}+)(?=${name ? '[\\s,.(]|$' : SIZE + OF})`, 'u').exec(after)?.[1] || '';
  const known = UNITS[word.toLowerCase()], counted = known ? null : measureOf(word);
  if (known || counted) {
    const rest = unit ? after : after.slice(after.indexOf(word) + word.length), size = new RegExp(`^${SIZE}`, 'iu').exec(rest);
    if (known) { value *= known[1]; measure = known[0]; }
    else measure = `${counted[0]}${size[1] ? ` ${stem(fold(size[1]))}` : ''}`;
    name ??= rest.slice(size[0].length).replace(new RegExp(`^${OF}`, 'u'), '');
  }
  const found = named(name ?? after);
  return found ? { ...found, value, measure } : whole;
}
function named(text) {
  const name = cleanLine(text.split(/[,(]/)[0]).replace(/\.$/, ''), key = keyOf(name);
  return key ? { name, key } : null;
}

// Feminine and masculine, one and many
const SIZES = {
  petit: [['petita', 'petites'], ['petit', 'petits']], xicotet: [['xicoteta', 'xicotetes'], ['xicotet', 'xicotets']],
  soper: [['sopera', 'soperes'], ['soper', 'sopers']], gran: [['gran', 'grans'], ['gran', 'grans']]
};
function fmtTotal(value, measure) {
  if (measure === 'g') return value >= 1000 ? `${fmtNumber(value / 1000, 'kg')} kg` : `${fmtNumber(value, 'g')} g`;
  if (measure === 'ml') return value >= 1000 ? `${fmtNumber(value / 1000, 'l')} l` : `${fmtNumber(value, 'ml')} ml`;
  const [word, size] = measure.split(' '), many = value > 1 ? 1 : 0;
  const sizes = SIZES[size]?.[word.endsWith('a') ? 0 : 1];
  return [fmtNumber(value, ''), measureOf(word)?.[many], sizes ? sizes[many] : size].filter(Boolean).join(' ');
}

// Rows to show: items for the same ingredient go together, with their amounts added when the unit is the same.
// A row with a single item keeps its text as written.
export function groupItems(items) {
  const groups = new Map();
  for (const item of items) {
    if (item.deleted) continue;
    const read = readItem(item.text), id = `${item.done ? 1 : 0} ${read.key}`;
    if (!groups.has(id)) groups.set(id, { done: item.done, items: [], reads: [] });
    const g = groups.get(id);
    g.items.push(item); g.reads.push(read);
  }
  return [...groups.values()].map(({ done, items: list, reads }) => {
    const main = reads.reduce((a, b) => (b.value || 0) > (a.value || 0) ? b : a), totals = new Map();
    for (const r of reads) if (r.value !== null) totals.set(r.measure, (totals.get(r.measure) || 0) + r.value);
    const name = main.name.charAt(0).toUpperCase() + main.name.slice(1);
    return { done, items: list, name, section: sectionOf(main.name, main.measure), total: list.length > 1 ? [...totals].map(([m, v]) => fmtTotal(v, m)).join(' + ') : '' };
  }).sort((a, b) => SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section) || a.name.localeCompare(b.name, 'ca'));
}

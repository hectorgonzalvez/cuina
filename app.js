// Views and navigation. The page shown depends on the address: #/r/ID, #/cuina/ID/STEP...

import { buildBackup, readBackup } from './js/backup.js';
import { COOKING_KEY, countText, createBoard } from './js/board.js';
import { readTimerKey, timerKey } from './js/cooking.js';
import { allRecipes, cleanPhotos, getPhoto, openDb, photoKeys, save } from './js/db.js';
import { createDesk, hasPhotosWaiting, withoutPhoto } from './js/desk.js';
import { closeForm, isDirty, openForm } from './js/form.js';
import { LANG } from './js/lang.js';
import { cleanMenu, lastCooked } from './js/menu.js';
import { pickerActions } from './js/picker.js';
import { ago, createPlanner } from './js/planner.js';
import { TYPES, coverOf, findDurations, fmtMin, mergeRecipes, newId, queryRecipes, scaleIngredient, tagsOf, totalTime } from './js/recipe.js';
import { REPO, SyncError, isKey, sync } from './js/sync.js';
import { SECTIONS } from './js/sections.js';
import { readShared } from './js/share.js';
import { cleanItems, deleteItem, editItem, groupItems, isBuyable, mergeItems, newItem, scaledText } from './js/shopping.js';
import { TYPE_COLOR, tileStyle } from './js/tile.js';
import { allTimers, coverTimers, loadTimers, stopTimer, timerText, toggleTimer, whenTimerEnds } from './js/timers.js';
import { $, escHtml, loadPhotos, photoTag, showDialog, toast } from './js/ui.js';

const LAST_BACKUP = 'cuina-last-backup';
const SYNC_KEY = 'cuina-sync-key', SYNC_SEEN = 'cuina-sync-seen', SYNC_AT = 'cuina-sync-at';
// Lists kept in this device, with what cleans them when they are read
const LISTS = { shopping: ['cuina-compra', cleanItems], menu: ['cuina-menu', cleanMenu] };
const app = $('#app');

let recipes = new Map();   // id → recipe, deleted ones included
let filters = { q: '', type: '', tag: '', fav: false, sort: 'az' };
let listScroll = 0;
let route = { view: '' };
let buried = [];           // recipes from a backup that are deleted here
let importNote = '';
let asking = '';           // recipe just cooked, to ask how it went
let amountShown = null;    // recipe in the dialog of quantities: { id, starting }
let shared = null;         // text sent from another app, for a new recipe
let choosing = new Set();  // ingredient positions to add to the shopping list
const checked = new Map(); // recipe id → Set of ingredient positions
const amounts = new Map(); // recipe id → servings, or multiplier if servings are unknown

const live = () => [...recipes.values()].filter(r => !r.deleted);
const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* the reminder just stays */ } },
  remove: k => { try { localStorage.removeItem(k); } catch { /* nothing stored */ } }
};

async function saveAll(list, photos, fromSync = false) {
  // Set first, so a sync running meanwhile already compares with this edit
  const before = list.map(r => [r.id, recipes.get(r.id)]);
  list.forEach(r => recipes.set(r.id, r));
  try {
    await save(list, photos);
  } catch (err) {
    console.error(err);
    before.forEach(([id, r]) => r ? recipes.set(id, r) : recipes.delete(id));
    toast(LANG.saveFailed);
    return false;
  }
  navigator.storage?.persist?.();
  if (!fromSync) syncSoon(2000);
  return true;
}
const touch = r => ({ ...r, updatedAt: Date.now() });

// Read every time, because another tab may have changed them
function readList(name) {
  const [key, clean] = LISTS[name];
  try { return clean(JSON.parse(store.get(key) || '[]')); } catch { return []; }
}
function saveList(name, items) {
  try { localStorage.setItem(LISTS[name][0], JSON.stringify(items)); return true; } catch (err) { console.error(err); toast(LANG.saveFailed); return false; }
}
function changeList(name, changed) {
  if (!changed.length) return true;
  if (!saveList(name, mergeItems(readList(name), changed))) return false;
  navigator.storage?.persist?.();
  syncSoon(2000);
  return true;
}
addEventListener('storage', e => { if (Object.values(LISTS).some(([key]) => key === e.key)) showNews(); });
addEventListener('storage', e => { if (e.key === COOKING_KEY) { board.load(); drawBoard(); } });

const getLive = id => { const r = recipes.get(id); return r && !r.deleted ? r : null; };
const menu = () => readList('menu').filter(e => !e.deleted);
const desk = createDesk({ live, get: getLive, saveAll });
const planner = createPlanner({
  live, get: getLive, menu, groupHtml, go: hash => go(hash),
  change: entries => { const ok = changeList('menu', entries); if (['menu', 'r'].includes(route.view)) refresh(); return ok; },
  buy: items => changeShopping(items),
  open: e => { const r = getLive(e.recipeId); if (!e.cooked) amounts.set(r.id, Math.round((r.servings || 1) * e.factor * 100) / 100); go(`#/r/${r.id}`); }
});
const board = createBoard({ live, get: getLive, store, checked, amounts, go: hash => go(hash), start: id => showAmount(id, true), draw: () => refresh(), ask: r => planner.askCooked(r) });
const drawBoard = () => { if (route.view === 'marxa') refresh(); };
whenTimerEnds(drawBoard);

// ── List ─────────────────────────────────────────────────────────────────────
function listView() {
  const all = live(), T = LANG.list, cooking = board.ids().length;
  if (!all.length) return `<div class="page narrow welcome"><div class="frieze" style="${tileStyle('sanefa')}"></div>
    <h1>${LANG.app}</h1><h2>${T.emptyTitle}</h2><p>${T.emptyText}</p>
    <a class="btn main" href="#/copia">${T.import}</a><a class="btn" href="#/nova">${T.add}</a></div>`;
  const tags = new Map();
  all.flatMap(tagsOf).forEach(t => tags.set(t, (tags.get(t) || 0) + 1));
  if (!tags.has(filters.tag)) filters.tag = '';
  return `<header class="top"><div class="head"><div><h1>${LANG.app}</h1><small id="count"></small></div>
      <a class="btn small" href="#/menu">${T.menu}</a><a class="btn small" href="#/compra">${T.shopping(toBuy())}</a><a class="btn small" href="#/copia">${T.data}</a><a class="btn small main" href="#/nova" aria-label="${T.add}">${T.addShort}</a></div>
    ${cooking ? `<a class="btn main" href="#/marxa">${LANG.board.open(cooking)}</a>` : ''}
    ${reminder(all)}
    <input class="search" id="q" type="search" value="${escHtml(filters.q)}" placeholder="${T.search}" aria-label="${T.search}" autocomplete="off">
    <div class="types">${TYPES.map(k => `<button data-act="type" data-k="${k}" aria-pressed="${filters.type === k}" style="--c:${TYPE_COLOR[k]}">${LANG.types[k]}</button>`).join('')}</div>
    <div class="row"><select id="tag" aria-label="${T.tag}"><option value="">${T.allTags}</option>${[...tags].sort((a, b) => a[0].localeCompare(b[0], 'ca')).map(([t, c]) => `<option value="${escHtml(t)}" ${t === filters.tag ? 'selected' : ''}>${escHtml(t)} (${c})</option>`).join('')}</select>
      <select id="sort" aria-label="${T.sort}">${['az', 'recent', 'forgotten'].map(k => `<option value="${k}" ${k === filters.sort ? 'selected' : ''}>${T[k]}</option>`).join('')}</select>
      <button class="btn small toggle" data-act="fav-filter" aria-pressed="${filters.fav}">${T.favorites}</button></div>
  </header><ul class="wall" id="wall"></ul>`;
}
function reminder(all) {
  if (store.get(SYNC_KEY)) return syncError && syncError !== 'offline' ? `<a class="reminder" href="#/copia">${LANG.list.syncFailed}</a>` : '';
  const last = Number(store.get(LAST_BACKUP)) || 0;
  const changes = last ? [...recipes.values()].filter(r => r.updatedAt > last).length : all.length;
  return changes ? `<a class="reminder" href="#/copia">${last ? LANG.list.pending(changes) : LANG.list.noBackup}</a>` : '';
}
function drawWall() {
  const cooked = lastCooked(menu()), found = queryRecipes(live(), filters, cooked);
  const when = r => filters.sort === 'forgotten' && cooked.has(r.id) ? ago(cooked.get(r.id)) : '';
  $('#count').textContent = LANG.list.count(found.length);
  $('#wall').innerHTML = found.map(r => {
    const cover = coverOf(r);
    return `<li><a href="#/r/${r.id}"><div class="sq" style="${tileStyle(r.name, r.type)}">${cover ? photoTag(cover) : ''}</div>
      <b>${escHtml(r.name)}</b><span>${[when(r), fmtMin(totalTime(r)), r.emoji].filter(Boolean).map(escHtml).join(' ')}</span></a></li>`;
  }).join('') || `<li class="empty"><p>${LANG.list.none}</p><button class="btn" data-act="clear">${LANG.list.clear}</button></li>`;
  loadPhotos($('#wall'));
}

// ── Recipe ───────────────────────────────────────────────────────────────────
const amountOf = r => amounts.get(r.id) ?? (r.servings || 1);
const factorOf = r => amountOf(r) / (r.servings || 1);

function ingredientList(r) {
  const factor = factorOf(r), done = checked.get(r.id) || new Set();
  return `<ul class="ing">${r.ingredients.map((text, i) => {
    if (text.endsWith(':')) return `<li class="sub">${escHtml(text.slice(0, -1))}</li>`;
    const q = scaleIngredient(text, factor), on = done.has(i);
    return `<li><button data-act="check" data-id="${r.id}" data-k="${i}" aria-pressed="${on}"><i style="${on ? tileStyle(text) : ''}"></i>
      <span>${escHtml(q.before)}${q.qty ? `<strong>${escHtml(q.qty)}</strong>` : ''}${escHtml(q.after)}${q.check ? ' <em>*</em>' : ''}</span></button></li>`;
  }).join('')}</ul>`;
}
function amountAndIngredients(r, title = LANG.recipe.ingredients) {
  const T = LANG.recipe, n = amountOf(r), factor = factorOf(r), check = r.ingredients.some(t => scaleIngredient(t, factor).check);
  return `<div class="serv"><h2>${escHtml(title)}</h2><div class="stepper">
      <button data-act="less" data-id="${r.id}" aria-label="${T.less}" ${n <= (r.servings ? 1 : 0.5) ? 'disabled' : ''}>−</button><output>${r.servings ? T.people(n) : T.times(n)}</output><button data-act="more" data-id="${r.id}" aria-label="${T.more}" ${n >= 100 ? 'disabled' : ''}>+</button></div></div>
    ${r.servings ? '' : `<small>${T.noServings}</small>`}
    ${ingredientList(r)}
    ${factor === 1 ? '' : `<small>${check ? T.check + ' ' : ''}${T.scaled}</small>`}`;
}
// While cooking, or before starting a recipe that has been picked from the kitchen
function showAmount(id, starting) {
  const r = recipes.get(id);
  amountShown = { id, starting };
  showDialog(amountAndIngredients(r, starting ? r.name : undefined), starting ? `<button class="btn main" data-act="cook-start" data-k="${id}">${LANG.recipe.start}</button>` : '');
}
const linkify = text => /^https?:\/\/\S+$/.test(text) ? `<a href="${escHtml(text)}" target="_blank" rel="noopener noreferrer">${escHtml(text)}</a>` : escHtml(text);

function recipeView(r) {
  const T = LANG.recipe, cover = coverOf(r), going = board.entry(r.id);
  const others = r.photos.filter(p => p.id !== cover);
  const meta = [LANG.typeOne[r.type], r.prep && r.cook ? `${T.prep(fmtMin(r.prep))} + ${T.cook(fmtMin(r.cook))}` : fmtMin(totalTime(r)), ...tagsOf(r)];
  return `<nav class="bar"><button data-act="back">${LANG.back}</button><span class="push"></span>
      <button data-act="favorite" aria-pressed="${r.favorite}">${r.favorite ? '★' : '☆'} ${T.favorite}</button><a href="#/edita/${r.id}">${T.edit}</a></nav>
    <div class="hero ${cover ? '' : 'tiled'}" style="${cover ? '' : tileStyle(r.name, r.type)}">${cover ? `<button data-act="photo" data-photo-id="${cover}" aria-label="${T.photo}">${photoTag(cover, r.name)}</button>` : ''}</div>
    <div class="frieze" style="${tileStyle('sanefa')}"></div>
    <article class="page recipe"><header><h1>${escHtml(r.name)}</h1><p class="meta">${meta.filter(Boolean).map(escHtml).join(' · ')}</p>
      <div class="stars" role="group" aria-label="${T.rating}">${[1, 2, 3, 4, 5].map(i => `<button data-act="rate" data-k="${i}" aria-pressed="${i <= r.rating}" aria-label="${T.stars(i)}">${i <= r.rating ? '★' : '☆'}</button>`).join('')}</div></header>
    <section class="col">${amountAndIngredients(r)}
      <div class="row pair">${r.ingredients.some(isBuyable) ? `<button class="btn" data-act="choose-open">${T.buy}</button>` : ''}<button class="btn" data-act="plan-open">${T.plan}</button></div>
      ${r.steps.length ? `<a class="btn main big" href="#/cuina/${r.id}/${going ? going.step + 1 : 1}">${going ? LANG.board.resume(going.step + 1, r.steps.length) : T.start}</a>` : ''}</section>
    <section class="col"><h2>${T.steps}</h2><ol class="steps">${r.steps.map(s => `<li><p>${escHtml(s.text)}</p>${s.photo ? `<button class="thumb wide" data-act="photo" data-photo-id="${s.photo}" aria-label="${T.photo}">${photoTag(s.photo)}</button>` : ''}</li>`).join('')}</ol>
      ${others.length ? `<div class="gallery">${others.map(p => `<button class="thumb" data-act="photo" data-photo-id="${p.id}" aria-label="${T.photo}">${photoTag(p.id, LANG.photoKinds[p.kind])}</button>`).join('')}</div>` : ''}
      ${r.notes ? `<h2>${T.notes}</h2><p class="notes">${escHtml(r.notes)}</p>` : ''}
      ${r.source ? `<h2>${T.source}</h2><p class="notes">${linkify(r.source)}</p>` : ''}
      ${planner.diary(r)}
      <div class="row"><button class="btn small" data-act="cooked-open">${T.cooked}</button><a class="btn small" href="#/nova/${r.id}">${T.duplicate}</a><button class="btn small" data-act="remove">${T.remove}</button></div></section>
    </article>`;
}

// ── Shopping list ────────────────────────────────────────────────────────────
function changeShopping(changed) {
  if (!changeList('shopping', changed)) return false;
  if (route.view === 'compra') drawShopping();
  return true;
}
function removeItems(items) {
  const gone = items.map(deleteItem);
  if (!changeShopping(gone)) return;
  toast(LANG.shopping.removed(items.length), LANG.undo, () => changeShopping(items.map((x, i) => editItem({ ...x, updatedAt: gone[i].updatedAt }, {}))));
}
const onList = () => readList('shopping').filter(x => !x.deleted);
const toBuy = () => groupItems(onList()).filter(g => !g.done).length;

function shoppingView() {
  const T = LANG.shopping;
  return `<nav class="bar"><button data-act="back">${LANG.back}</button></nav><div class="page narrow"><div><h1>${T.title}</h1><small id="left" role="status"></small></div>
    <form id="buy-form" class="add"><input id="buy" aria-label="${T.addLabel}" placeholder="${T.example}" autocomplete="off" enterkeyhint="done"><button class="btn main">${T.add}</button></form>
    <div id="shopping"></div></div>`;
}
function groupHtml(g) {
  const [first] = g.items, many = g.items.length > 1, q = scaleIngredient(first.text);
  const text = many ? `${escHtml(g.name)}${g.total ? `: <strong>${escHtml(g.total)}</strong>` : ''}` : `${escHtml(q.before)}${q.qty ? `<strong>${escHtml(q.qty)}</strong>` : ''}${escHtml(q.after)}`;
  const detail = many ? g.items.map(x => x.recipe ? `${x.text} (${x.recipe})` : x.text).join(' · ') : first.recipe;
  return `${text}${detail ? `<small>${escHtml(detail)}</small>` : ''}`;
}
const shoppingRow = g => `<li><button data-act="buy" data-k="${g.items.map(x => x.id).join(' ')}" aria-pressed="${g.done}"><i style="${g.done ? tileStyle(g.name) : ''}"></i><span>${groupHtml(g)}</span></button></li>`;
// In the order of the shop
const bySection = groups => SECTIONS.map(s => [s, groups.filter(g => g.section === s)]).filter(([, list]) => list.length)
  .map(([s, list]) => `<li class="sub">${LANG.shopping.sections[s]}</li>${list.map(shoppingRow).join('')}`).join('');
function drawShopping() {
  const T = LANG.shopping, items = onList(), groups = groupItems(items), left = groups.filter(g => !g.done), bought = groups.filter(g => g.done);
  const from = new Map(items.filter(x => x.recipeId).map(x => [x.recipeId, x.recipe]));
  $('#left').textContent = items.length ? T.left(left.length) : '';
  $('#shopping').innerHTML = items.length ? `<ul class="ing">${bySection(left)}</ul>
    ${bought.length ? `<h2>${T.bought}</h2><ul class="ing">${bought.map(shoppingRow).join('')}</ul><button class="btn small" data-act="clear-bought">${T.clearBought}</button>` : ''}
    ${from.size ? `<h2>${T.recipes}</h2><ul class="from">${[...from].map(([id, name]) => `<li>${recipes.get(id)?.name ? `<a href="#/r/${id}">${escHtml(name)}</a>` : `<span>${escHtml(name)}</span>`}<button data-act="drop-recipe" data-k="${id}" aria-label="${escHtml(T.dropRecipe(name))}">×</button></li>`).join('')}</ul>` : ''}` : `<p>${T.empty}</p>`;
}
function showChoices(r) {
  const T = LANG.shopping, factor = factorOf(r), again = onList().some(x => x.recipeId === r.id);
  showDialog(`<h2>${T.choose}</h2><p>${T.chooseHint}${again ? ` ${T.again}` : ''}</p><ul class="ing">${r.ingredients.map((text, i) => {
    if (!isBuyable(text)) return `<li class="sub">${escHtml(text.slice(0, -1))}</li>`;
    const on = choosing.has(i);
    return `<li><button data-act="choose" data-k="${i}" aria-pressed="${on}"><i style="${on ? tileStyle(text) : ''}"></i><span>${escHtml(scaledText(text, factor))}</span></button></li>`;
  }).join('')}</ul>`, `<button class="btn main" data-act="choose-done" ${choosing.size ? '' : 'disabled'}>${T.confirm(choosing.size)}</button>`);
}
document.addEventListener('submit', e => {
  if (e.target.id !== 'buy-form') return;
  e.preventDefault();
  const items = $('#buy').value.split(/,(?!\d)/).map(x => newItem(x)).filter(x => x.text);
  if (items.length && changeShopping(items)) $('#buy').value = '';
  $('#buy').focus();
});

// ── Cooking ──────────────────────────────────────────────────────────────────
function cookView(r, i) {
  const T = LANG.cook, s = r.steps[i], total = r.steps.length, len = s.text.length, alone = board.entry(r.id)?.alone;
  const size = len < 75 ? 38 : len < 150 ? 31 : 26;
  return `<div class="cook"><nav class="bar">${board.ids().length > 1 ? `<button data-act="cook-board">‹ ${LANG.board.title}</button>` : `<button data-act="cook-exit">${T.exit}</button><button data-act="board-add" aria-label="${LANG.board.add}">${LANG.board.addShort}</button>`}<span class="push"></span><button data-act="cook-leave">${T.leave}</button><button data-act="cook-ingredients">${T.ingredients}</button></nav>
    <div class="prog" aria-hidden="true">${r.steps.map((x, k) => `<i class="${k === i ? 'now' : ''}" style="${k < i ? tileStyle(r.name, r.type) : ''}"></i>`).join('')}</div>
    <div class="say"><small>${T.step(i + 1, total)}</small>${s.photo ? `<div class="step-photo">${photoTag(s.photo)}</div>` : ''}<p style="--fs:${size}px">${escHtml(s.text)}</p>
      <div class="row">${findDurations(s.text).map(secs => {
        const key = timerKey(r.id, i, secs), text = timerText(key);
        return `<button class="timer" data-act="timer" data-key="${key}" data-secs="${secs}">${text ? `<span data-clock="${key}">${text}</span>` : countText(secs)}</button>`;
      }).join('')}<button class="btn" data-act="cook-alone">${alone ? LANG.board.hands : LANG.board.alone}</button></div></div>
    <div class="nav"><button data-act="cook-go" data-k="${i}" ${i ? '' : 'disabled'}>${LANG.back}</button><button data-act="${i < total - 1 ? 'cook-go' : 'cook-finish'}" data-k="${i + 2}">${i < total - 1 ? T.next : T.finish}</button></div></div>`;
}
// From another recipe it takes its place in the history: going back to an old step would lose the current one
function startCooking(id) {
  const hash = `#/cuina/${id}/1`;
  if (route.view !== 'cuina') { go(hash); return; }
  history.replaceState(history.state, '', hash);
  navigate();
}
let wakeLock;
const inKitchen = () => ['cuina', 'marxa'].includes(route.view);
async function keepAwake(on) {
  if (!on) { wakeLock?.release(); wakeLock = null; return; }
  if (wakeLock && !wakeLock.released) return;
  try {
    const lock = await navigator.wakeLock?.request('screen');
    if (inKitchen()) wakeLock = lock; else lock?.release();
  } catch { /* low battery: the phone decides */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && inKitchen()) keepAwake(true); });

// ── Sync ─────────────────────────────────────────────────────────────────────
const SYNC_EVERY = 30000, SYNC_RETRY = 300000;
let syncing = false, syncAgain = false, syncTimer, syncError = '', syncNote = '', syncStarted = 0;
const device = {
  recipes: () => recipes,
  list: readList,
  saveList: (name, items) => { if (!saveList(name, items)) throw new SyncError('storage'); showNews(); },
  photoKeys, getPhoto,
  saveRecipes: async list => { if (!await saveAll(list, [], true)) throw new SyncError('storage'); showNews(); },
  savePhoto: async photo => { if (!await saveAll([], [photo], true)) throw new SyncError('storage'); }
};
const fmtDate = ms => new Date(ms).toLocaleString('ca', { dateStyle: 'long', timeStyle: 'short' });

function syncSoon(ms = 0) {
  clearTimeout(syncTimer);
  if (store.get(SYNC_KEY)) syncTimer = setTimeout(runSync, ms);
}
async function runSync() {
  const key = store.get(SYNC_KEY), T = LANG.sync;
  if (!key) return;
  if (syncing) { syncAgain = true; return; }
  const errorBefore = syncError;
  let photosCame = false;
  syncing = true; syncAgain = false; syncStarted = Date.now();
  setSyncNote(T.working);
  try {
    const seen = await sync(device, key, store.get(SYNC_SEEN), (way, i, total) => {
      if (way === 'down') photosCame = true;
      setSyncNote(T[way](i, total));
    });
    if (store.get(SYNC_KEY) === key) { store.set(SYNC_SEEN, seen); store.set(SYNC_AT, Date.now()); }
    syncError = '';
  } catch (err) {
    console.error(err);
    syncError = err.kind || 'other';
  }
  syncing = false;
  setSyncNote('');
  if (photosCame || syncError !== errorBefore) showNews();
  if (syncAgain) syncSoon(); else if (syncError === 'offline' || syncError === 'busy') syncSoon(SYNC_RETRY);
}
function syncText() {
  if (syncNote) return syncNote;
  if (syncError) return LANG.sync.errors[syncError];
  const at = Number(store.get(SYNC_AT));
  return at ? LANG.sync.done(fmtDate(at)) : '';
}
function setSyncNote(text) {
  syncNote = text;
  if ($('#sync-status')) $('#sync-status').textContent = syncText();
}
// Shows what has arrived, without disturbing whoever is cooking, writing or searching
function showNews() {
  if (['cuina', 'edita', 'nova', 'fotos'].includes(route.view)) return;
  if (route.view === 'compra') drawShopping();
  else if (document.activeElement?.id === 'q') drawWall();
  else refresh();
}
function syncIfStale() { if (!document.hidden && Date.now() - syncStarted > SYNC_EVERY) syncSoon(); }
document.addEventListener('visibilitychange', syncIfStale);
addEventListener('focus', syncIfStale);
addEventListener('online', () => syncSoon());

function syncPanel() {
  const T = LANG.sync;
  if (store.get(SYNC_KEY)) return `<section class="panel"><h2>${T.title}</h2><p id="sync-status" role="status">${escHtml(syncText())}</p>
      <div class="row"><button class="btn main" data-act="sync">${T.now}</button><button class="btn" data-act="disconnect">${T.disconnect}</button></div></section>`;
  const url = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: T.keyName(matchMedia('(pointer:coarse)').matches), description: REPO, expires_in: 'none', contents: 'write' })}`;
  return `<section class="panel"><h2>${T.title}</h2><p>${T.intro}</p>
      <ol class="howto">${T.how.map(([link, text]) => `<li>${link ? `<a href="${escHtml(url)}" target="_blank" rel="noopener noreferrer">${link}</a>` : ''}${text}</li>`).join('')}</ol>
      <form id="sync-form" class="field"><label for="sync-key">${T.key}</label><input id="sync-key" type="password" autocomplete="off" required><button class="btn main">${T.connect}</button></form></section>`;
}
document.addEventListener('submit', e => {
  if (e.target.id !== 'sync-form') return;
  e.preventDefault();
  const key = $('#sync-key').value.trim();
  if (!isKey(key)) { toast(LANG.sync.badKey); return; }
  store.set(SYNC_KEY, key);
  store.remove(SYNC_SEEN); store.remove(SYNC_AT);
  syncError = '';
  runSync();
  render();
});

// ── Backup ───────────────────────────────────────────────────────────────────
function backupView() {
  const T = LANG.backup, last = Number(store.get(LAST_BACKUP));
  return `<nav class="bar"><button data-act="back">${LANG.back}</button></nav><div class="page narrow"><h1>${T.title}</h1><p>${T.intro}</p>
    <section class="panel"><h2>${LANG.desk.title}</h2><p>${LANG.desk.left(withoutPhoto(live()))}.</p><a class="btn main" href="#/fotos">${LANG.desk.choose}</a></section>
    ${syncPanel()}
    <section class="panel"><h2>${T.exportTitle}</h2><p>${T.exportText} ${last ? T.last(fmtDate(last)) : T.never}</p>
      <button class="btn main" data-act="export" ${live().length ? '' : 'disabled'}>${T.export}</button></section>
    <section class="panel"><h2>${T.importTitle}</h2><p>${T.importText}</p>
      <label class="btn">${T.import}<input type="file" id="import" accept=".zip,.json,application/zip,application/json"></label>
      <p role="status">${escHtml(importNote)}</p>
      ${buried.length ? `<p>${T.buried(buried.length)}</p><button class="btn small" data-act="restore">${T.restore}</button>` : ''}</section></div>`;
}
async function exportBackup(button) {
  const T = LANG.backup, startedAt = Date.now();
  button.disabled = true; button.textContent = T.working;
  try {
    const { blob, missing } = await buildBackup([...recipes.values()], readList('menu'), getPhoto);
    const d = new Date(), pad = x => String(x).padStart(2, '0');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `la-meua-cuina-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    store.set(LAST_BACKUP, startedAt);
    toast(missing ? T.missing(missing) : T.exported);
  } catch (err) { console.error(err); toast(T.exportFailed); }
  if (route.view === 'copia') render();
}
async function importBackup(file) {
  const T = LANG.backup;
  let data;
  importNote = T.working; buried = []; render();
  try { data = await readBackup(file); } catch (err) { console.error(err); importNote = T.importFailed; render(); return; }
  const m = mergeRecipes(recipes, data.recipes);
  const ok = await saveAll(m.write, data.photos) && changeList('menu', data.menu);
  importNote = ok ? `${T.result(m)}.${data.invalid ? ' ' + T.invalid(data.invalid) : ''}` : LANG.saveFailed;
  buried = ok ? m.buried : [];
  if (route.view === 'copia') render();
}

// ── Navigation ───────────────────────────────────────────────────────────────
const go = hash => { location.hash = hash; };
const replace = hash => { history.replaceState(null, '', hash); navigate(); };
const back = () => { if (history.state?.inside) history.back(); else replace('#/'); };

function parseRoute() {
  const [view = '', id, step] = location.hash.replace(/^#\//, '').split('/');
  return { view, id, step: Number(step) || 1 };
}
let shownHash = null;
function navigate() {
  if (isDirty() && location.hash !== shownHash) {
    if (!confirm(LANG.form.discard)) { history.pushState({ inside: true }, '', shownHash); return; }
  }
  if (route.view === '' && shownHash !== null) listScroll = scrollY;
  // Marks pages reached from inside the app, so "back" never leaves it
  if (shownHash !== null && !history.state) history.replaceState({ inside: true, board: route.view === 'marxa' }, '');
  closeForm();
  $('#dialog').close();
  shownHash = location.hash;
  route = parseRoute();
  if (route.view === '') planner.thisWeek();
  followSteps();
  if (route.view !== 'copia') { importNote = ''; buried = []; }
  render();
  scrollTo(0, route.view === '' ? listScroll : 0);
  if (asking && (route.view === 'marxa' || route.view === 'r' && route.id === asking)) planner.askCooked(recipes.get(asking));
  asking = '';
}
// The step on screen is the one to come back to
function followSteps() {
  const r = route.view === 'cuina' && getLive(route.id);
  if (r && r.steps.length) board.follow(r.id, stepOf(r));
}
const stepOf = r => Math.min(Math.max(route.step, 1), r.steps.length) - 1;
function render() {
  const r = recipes.get(route.id), found = r && !r.deleted;
  keepAwake(inKitchen());
  coverTimers(route.view === 'marxa' ? board.ids() : []);
  document.title = found ? `${r.name} · ${LANG.app}` : LANG.app;
  if (route.view === 'copia') app.innerHTML = backupView();
  else if (route.view === 'compra') { app.innerHTML = shoppingView(); drawShopping(); }
  else if (route.view === 'marxa') app.innerHTML = board.view();
  else if (route.view === 'menu') app.innerHTML = planner.view();
  else if (route.view === 'fotos') { app.innerHTML = desk.view(); desk.drawStatus(); }
  else if (route.view === 'nova') {
    openForm(app, found ? { ...r, id: newId(), name: LANG.recipe.copyName(r.name), createdAt: 0 } : null, true, saveForm, live(), shared);
    shared = null;
  }
  else if (route.view === 'edita' && found) openForm(app, r, false, saveForm, live());
  else if (route.view === 'cuina' && found && r.steps.length) app.innerHTML = cookView(r, stepOf(r));
  else if (route.view === 'r' && found) app.innerHTML = recipeView(r);
  else {
    if (route.view) { toast(LANG.notFound); history.replaceState(null, '', '#/'); shownHash = location.hash; route = parseRoute(); }
    app.innerHTML = listView();
    if ($('#wall')) drawWall();
  }
  loadPhotos(app);
}
// Draws again without losing the focused button
function refresh() {
  const { act, k } = document.activeElement?.dataset || {};
  render();
  if (act) $(`[data-act="${act}"]${k ? `[data-k="${k}"]` : ''}`)?.focus({ preventScroll: true });
}
async function saveForm(recipe, photos) {
  const isNew = route.view === 'nova';
  if (!await saveAll([recipe], photos)) return false;
  toast(LANG.form.saved);
  closeForm();
  if (isNew) replace(`#/r/${recipe.id}`); else back();
  return true;
}

// ── Events ───────────────────────────────────────────────────────────────────
const actions = {
  ...pickerActions, ...desk.actions, ...planner.actions, ...board.actions,
  back,
  close: () => $('#dialog').close(),
  type: b => { filters.type = filters.type === b.dataset.k ? '' : b.dataset.k; refresh(); },
  'fav-filter': () => { filters.fav = !filters.fav; refresh(); },
  clear: () => { filters = { q: '', type: '', tag: '', fav: false, sort: filters.sort }; render(); },
  check: b => {
    const { id, k } = b.dataset, set = checked.get(id) || new Set(), i = Number(k), on = !set.has(i);
    if (on) set.add(i); else set.delete(i);
    checked.set(id, set);
    board.save();
    b.setAttribute('aria-pressed', on);
    $('i', b).outerHTML = `<i style="${on ? tileStyle(recipes.get(id).ingredients[i]) : ''}"></i>`;
  },
  buy: b => {
    const ids = b.dataset.k.split(' '), done = b.getAttribute('aria-pressed') !== 'true';
    changeShopping(onList().filter(x => ids.includes(x.id)).map(x => editItem(x, { done })));
  },
  'clear-bought': () => removeItems(onList().filter(x => x.done)),
  'drop-recipe': b => removeItems(onList().filter(x => x.recipeId === b.dataset.k)),
  // Ingredients already ticked in the recipe are at hand, so they start out unselected
  'choose-open': () => {
    const r = recipes.get(route.id), have = checked.get(r.id) || new Set();
    choosing = new Set([...r.ingredients.keys()].filter(i => isBuyable(r.ingredients[i]) && !have.has(i)));
    showChoices(r);
  },
  choose: b => {
    const i = Number(b.dataset.k), d = $('#dialog'), top = d.scrollTop;
    if (!choosing.delete(i)) choosing.add(i);
    showChoices(recipes.get(route.id));
    d.scrollTop = top;
    $(`[data-act="choose"][data-k="${i}"]`, d).focus({ preventScroll: true });
  },
  'choose-done': () => {
    const r = recipes.get(route.id), factor = factorOf(r), old = onList().filter(x => x.recipeId === r.id).map(deleteItem);
    const items = [...choosing].sort((a, b) => a - b).map(i => newItem(scaledText(r.ingredients[i], factor), r));
    $('#dialog').close();
    if (changeShopping([...old, ...items])) toast(LANG.shopping.added(items.length), LANG.shopping.see, () => go('#/compra'));
  },
  'plan-open': () => { const r = recipes.get(route.id); planner.askDay(r, factorOf(r)); },
  'cooked-open': () => planner.askCooked(recipes.get(route.id)),
  less: b => changeAmount(b, -1),
  more: b => changeAmount(b, 1),
  favorite: async () => { const r = recipes.get(route.id); if (await saveAll([touch({ ...r, favorite: !r.favorite })])) refresh(); },
  rate: async b => {
    const r = recipes.get(route.id), k = Number(b.dataset.k);
    if (await saveAll([touch({ ...r, rating: r.rating === k ? 0 : k })])) refresh();
  },
  photo: b => showDialog(photoTag(b.dataset.photoId)),
  remove: async () => {
    const r = recipes.get(route.id);
    if (!await saveAll([touch({ id: r.id, deleted: true })])) return;
    back();
    toast(LANG.recipe.removed(r.name), LANG.undo, async () => { if (await saveAll([touch(r)]) && route.view === '') render(); });
  },
  // Steps replace each other in the history, so "back" returns to the recipe
  'cook-go': b => {
    const forward = Number(b.dataset.k) > route.step;
    history.replaceState(history.state, '', `#/cuina/${route.id}/${b.dataset.k}`);
    shownHash = location.hash; route = parseRoute(); followSteps(); render(); scrollTo(0, 0);
    $(`.nav button:${forward ? 'last' : 'first'}-child`).focus({ preventScroll: true });
  },
  'cook-exit': () => { if (history.state?.inside) history.back(); else replace(`#/r/${route.id}`); },
  'cook-board': () => { if (history.state?.board) history.back(); else replace('#/marxa'); },
  'cook-finish': () => { asking = route.id; board.end(route.id, LANG.board.finished); actions['cook-exit'](); },
  'cook-leave': () => { board.end(route.id, LANG.cook.left, true); actions['cook-exit'](); },
  'cook-alone': () => {
    const alone = !board.entry(route.id).alone;
    board.setAlone(route.id, alone);
    if (alone) actions['cook-board'](); else refresh();
  },
  'cook-start': b => startCooking(b.dataset.k),
  'cook-ingredients': () => showAmount(route.id, false),
  timer: b => {
    const { id, step } = readTimerKey(b.dataset.key);
    toggleTimer(b.dataset.key, LANG.timer.label(recipes.get(id).name, step + 1), Number(b.dataset.secs));
    refresh();
  },
  'stop-timer': b => {
    const { key } = b.dataset, t = allTimers().find(x => x.key === key);
    // What was waiting for this timer needs hands now
    if (t && t.end <= Date.now()) board.setAlone(readTimerKey(key).id, false);
    stopTimer(key);
    if (inKitchen()) refresh();
  },
  sync: () => runSync(),
  disconnect: () => {
    [SYNC_KEY, SYNC_SEEN, SYNC_AT].forEach(store.remove);
    syncError = '';
    render();
    toast(LANG.sync.disconnected);
  },
  export: exportBackup,
  restore: async () => {
    const count = buried.length;
    if (!await saveAll(buried.map(touch))) return;
    buried = []; importNote = `${LANG.backup.result({ added: count })}.`; render();
  }
};
function changeAmount(b, dir) {
  const r = recipes.get(b.dataset.id), step = r.servings ? 1 : 0.5;
  amounts.set(r.id, Math.max(step, amountOf(r) + dir * step));
  board.save();
  const d = $('#dialog'), top = d.scrollTop;
  if (!d.open) { refresh(); return; }
  showAmount(amountShown.id, amountShown.starting);
  d.scrollTop = top;
  $(`[data-act="${b.dataset.act}"]`, d).focus({ preventScroll: true });
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) actions[b.dataset.act]?.(b);
  else if (e.target.id === 'dialog') e.target.close();
});
document.addEventListener('input', e => { if (e.target.id === 'q') { filters.q = e.target.value; drawWall(); } });
document.addEventListener('change', e => {
  if (e.target.id === 'tag' || e.target.id === 'sort') { filters[e.target.id] = e.target.value; drawWall(); }
  if (e.target.id === 'import' && e.target.files[0]) importBackup(e.target.files[0]);
});
document.addEventListener('keydown', e => {
  if (route.view !== 'cuina' || $('#dialog').open) return;
  if (e.key === 'ArrowRight') $('.nav button:last-child[data-act="cook-go"]')?.click();
  if (e.key === 'ArrowLeft') $('.nav button:first-child')?.click();
});
addEventListener('popstate', navigate);
addEventListener('beforeunload', e => { if (isDirty() || hasPhotosWaiting()) e.preventDefault(); });

// ── Start ────────────────────────────────────────────────────────────────────
history.scrollRestoration = 'manual';
try {
  await openDb();
  await cleanPhotos();
  recipes = new Map((await allRecipes()).map(r => [r.id, r]));
  board.load();
  loadTimers();
  shared = readShared(location.search);
  if (location.search) history.replaceState(null, '', location.pathname + (shared ? '#/nova' : location.hash));
  navigate();
  syncSoon();
} catch (err) {
  console.error(err);
  app.innerHTML = `<p class="page narrow">${LANG.startFailed}</p>`;
}
navigator.serviceWorker?.register('sw.js').catch(console.error);

// Views of the weekly menu and of the cooking diary

import { LANG } from './lang.js';
import { addDays, daysBetween, diaryOf, isDay, mondayOf, newEntry, toDate, today } from './menu.js';
import { mini, pickRecipe } from './picker.js';
import { deleteItem, editItem, groupItems, isBuyable, newItem, scaledText } from './shopping.js';
import { tileStyle } from './tile.js';
import { $, escHtml, showDialog, toast } from './ui.js';

const T = LANG.menu;
const AHEAD = 14;     // days offered when a recipe is put on the menu
const fmt = (day, options) => toDate(day).toLocaleDateString('ca', options);
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
const dayName = day => day === today() ? T.today(fmt(day, { weekday: 'long', day: 'numeric' })) : capital(fmt(day, { weekday: 'long', day: 'numeric' }));

export const ago = day => T.ago(daysBetween(day, today()));

// get(id) → live recipe, live() → recipes, menu() → entries, change(entries) stores them and draws again,
// buy(items) adds them to the shopping list, groupHtml(group) its text, open(entry) shows the recipe, go(hash)
export function createPlanner({ get, live, menu, change, buy, groupHtml, open, go }) {
  let monday = '';        // week on screen, or '' for the current one
  let current = '';       // entry shown in the dialog
  let cooking = null;     // { recipe, entry } being written in the diary
  let buying = null;      // { entries, groups, off }
  let placing = null;     // { recipe, factor } waiting for a day

  const people = e => { const r = get(e.recipeId); return !r ? '' : r.servings ? LANG.recipe.people(Math.round(r.servings * e.factor * 10) / 10) : e.factor === 1 ? '' : LANG.recipe.times(e.factor); };
  const find = id => menu().find(e => e.id === id);
  const on = day => menu().filter(e => e.day === day);
  const week = () => { const first = monday || mondayOf(today()); return [0, 1, 2, 3, 4, 5, 6].map(i => addDays(first, i)); };

  // ── Week ───────────────────────────────────────────────────────────────────
  function view() {
    const days = week(), short = { day: 'numeric', month: 'long' };
    return `<nav class="bar"><button data-act="back">${LANG.back}</button></nav><div class="page narrow"><h1>${T.title}</h1>
      <div class="stepper week"><button data-act="week" data-k="-7" aria-label="${T.before}">‹</button><strong>${fmt(days[0], short)} – ${fmt(days[6], short)}</strong><button data-act="week" data-k="7" aria-label="${T.after}">›</button></div>
      <ol class="days">${days.map(day => `<li class="${day < today() ? 'past' : ''}"><div class="row"><h2>${dayName(day)}</h2><span class="push"></span><button class="btn small" data-act="plan" data-k="${day}" aria-label="${T.addTo(fmt(day, { weekday: 'long' }))}">+</button></div>
        <ul class="pick">${on(day).map(row).join('')}</ul></li>`).join('')}</ol>
      ${days[6] < today() ? '' : `<button class="btn main big" data-act="menu-buy" ${upcoming().length ? '' : 'disabled'}>${T.buy}</button>`}</div>`;
  }
  function row(e) {
    const details = [people(e), e.cooked && T.cooked, e.note].filter(Boolean).join(' · ');
    return `<li><button data-act="entry" data-k="${e.id}" class="${e.cooked ? 'cooked' : ''}">${mini(get(e.recipeId) || e)}<span>${escHtml(e.name)}${details ? `<small>${escHtml(details)}</small>` : ''}</span></button></li>`;
  }

  // ── One dish ───────────────────────────────────────────────────────────────
  function showEntry(id) {
    const e = find(id), r = e && get(e.recipeId);
    if (!e) { $('#dialog').close(); return; }
    current = id;
    const days = [...new Set([e.day, ...Array.from({ length: AHEAD }, (_, i) => addDays(today(), i))])].sort();
    showDialog(`<h2>${escHtml(e.name)}</h2>${e.note ? `<p class="notes">${escHtml(e.note)}</p>` : ''}
      ${r && !e.cooked ? `<div class="stepper"><button data-act="entry-amount" data-k="-1" aria-label="${LANG.recipe.less}" ${e.factor * (r.servings || 2) <= 1 ? 'disabled' : ''}>−</button><output>${people(e) || LANG.recipe.times(1)}</output><button data-act="entry-amount" data-k="1" aria-label="${LANG.recipe.more}">+</button></div>` : ''}
      ${e.cooked ? `<p>${escHtml(capital(fmt(e.day, { dateStyle: 'full' })))}</p>` : `<div class="field"><label for="entry-day">${T.day}</label><select id="entry-day">${days.map(d => `<option value="${d}" ${d === e.day ? 'selected' : ''}>${dayName(d)}</option>`).join('')}</select></div>`}
      ${r ? `<button class="btn main" data-act="entry-open">${T.open}</button>` : ''}
      <button class="btn" data-act="entry-cooked">${e.cooked ? T.editNote : T.markCooked}</button>
      <button class="btn" data-act="entry-remove">${e.cooked ? T.removeCooked : T.remove}</button>`);
  }
  function edit(id, changes) { const e = find(id); return e && change([editItem(e, changes)]); }

  // ── Diary ──────────────────────────────────────────────────────────────────
  function askCooked(recipe, entry = null) {
    cooking = { recipe, entry };
    const day = entry && entry.day < today() ? entry.day : today();
    showDialog(`<h2>${T.how}</h2><p>${escHtml(recipe.name)}</p>
      <div class="field"><label for="cooked-note">${T.note}</label><small id="h-note">${T.noteHint}</small><textarea id="cooked-note" rows="3" aria-describedby="h-note">${escHtml(entry?.note || '')}</textarea></div>
      <div class="field"><label for="cooked-day">${T.day}</label><input type="date" id="cooked-day" value="${day}" max="${today()}"></div>`,
      `<button class="btn main" data-act="cooked-save">${T.save}</button>`);
  }
  function saveCooked() {
    const { recipe, entry } = cooking, typed = $('#cooked-day').value, day = isDay(typed) && typed <= today() ? typed : today(), note = $('#cooked-note').value.trim();
    // The dish planned for that day is the one that has been cooked
    const e = (entry && find(entry.id)) || on(day).find(x => !x.cooked && recipe.id && x.recipeId === recipe.id) || newEntry(day, recipe);
    $('#dialog').close();
    if (change([editItem(e, { cooked: true, day, note })])) toast(T.savedCooked);
  }
  function diary(r) {
    const list = diaryOf(menu(), r.id);
    return `${list.length ? `<h2>${T.diary}</h2><ul class="diary">${list.map(e => `<li><button data-act="entry" data-k="${e.id}"><strong>${escHtml(fmt(e.day, { dateStyle: 'long' }))}</strong> <small>${ago(e.day)}</small>${e.note ? `<span class="notes">${escHtml(e.note)}</span>` : ''}</button></li>`).join('')}</ul>` : ''}`;
  }

  // ── From the menu to the shopping list ─────────────────────────────────────
  const upcoming = () => { const days = week(); return menu().filter(e => days.includes(e.day) && e.day >= today() && !e.cooked && get(e.recipeId)?.ingredients.some(isBuyable)); };
  function openBuying() {
    const all = upcoming(), fresh = all.filter(e => !e.listed), entries = fresh.length ? fresh : all;
    const items = entries.flatMap(e => { const r = get(e.recipeId); return r.ingredients.filter(isBuyable).map(t => newItem(scaledText(t, e.factor), r)); });
    buying = { entries, groups: groupItems(items), off: new Set(), again: !fresh.length };
    showBuying();
  }
  function showBuying() {
    const { entries, groups, off, again } = buying, S = LANG.shopping, count = groups.length - off.size;
    showDialog(`<h2>${S.choose}</h2><p>${escHtml(entries.map(e => e.name).join(' · '))}</p><p>${S.chooseHint}${again ? ` ${T.again}` : ''}</p>
      <ul class="ing">${groups.map((g, i) => `<li><button data-act="menu-choose" data-k="${i}" aria-pressed="${!off.has(i)}"><i style="${off.has(i) ? '' : tileStyle(g.name)}"></i><span>${groupHtml(g)}</span></button></li>`).join('')}</ul>`,
      `<button class="btn main" data-act="menu-buy-done" ${count ? '' : 'disabled'}>${S.confirm(count)}</button>`);
  }

  // ── A recipe looks for a day ───────────────────────────────────────────────
  function askDay(recipe, factor) {
    placing = { recipe, factor };
    showDialog(`<h2>${T.which}</h2><ul class="pick">${Array.from({ length: AHEAD }, (_, i) => addDays(today(), i)).map(day => {
      const there = on(day).map(e => e.name).join(' · ');
      return `<li><button class="plain" data-act="place" data-k="${day}"><span>${dayName(day)}${there ? `<small>${escHtml(there)}</small>` : ''}</span></button></li>`;
    }).join('')}</ul>`);
  }

  document.addEventListener('change', e => { if (e.target.id === 'entry-day') { edit(current, { day: e.target.value }); showEntry(current); $('#entry-day')?.focus(); } });

  return {
    view, diary, askCooked, askDay,
    thisWeek: () => { monday = ''; },
    actions: {
      week: b => { monday = addDays(week()[0], Number(b.dataset.k)); change([]); },
      plan: b => pickRecipe({ title: T.pickTitle(fmt(b.dataset.k, { weekday: 'long' })), recipes: live(), free: true, onPick: r => change([newEntry(b.dataset.k, r)]) }),
      place: b => {
        $('#dialog').close();
        if (change([newEntry(b.dataset.k, placing.recipe, placing.factor)])) toast(T.placed(fmt(b.dataset.k, { weekday: 'long' })), T.see, () => go('#/menu'));
      },
      entry: b => showEntry(b.dataset.k),
      'entry-open': () => { const e = find(current); $('#dialog').close(); if (e) open(e); },
      'entry-amount': b => {
        const e = find(current), r = e && get(e.recipeId);
        if (!r) return;
        const base = r.servings || 1, step = r.servings ? 1 : 0.5;
        edit(current, { factor: Math.min(100, Math.max(step, Math.round((e.factor * base + Number(b.dataset.k) * step) * 100) / 100)) / base });
        showEntry(current);
        $(`[data-act="entry-amount"][data-k="${b.dataset.k}"]`)?.focus();
      },
      'entry-cooked': () => { const e = find(current); if (e) askCooked(get(e.recipeId) || { name: e.name }, e); },
      'entry-remove': () => {
        const e = find(current);
        $('#dialog').close();
        if (!e) return;
        const gone = deleteItem(e);
        if (change([gone])) toast(T.removed(e.name), LANG.undo, () => change([editItem({ ...e, updatedAt: gone.updatedAt }, {})]));
      },
      'cooked-save': saveCooked,
      'menu-buy': openBuying,
      'menu-choose': b => {
        const i = Number(b.dataset.k), d = $('#dialog'), top = d.scrollTop;
        if (!buying.off.delete(i)) buying.off.add(i);
        showBuying();
        d.scrollTop = top;
        $(`[data-act="menu-choose"][data-k="${i}"]`, d).focus({ preventScroll: true });
      },
      'menu-buy-done': () => {
        const groups = buying.groups.filter((_, i) => !buying.off.has(i));
        $('#dialog').close();
        if (!buy(groups.flatMap(g => g.items))) return;
        change(buying.entries.map(e => find(e.id)).filter(Boolean).map(e => editItem(e, { listed: true })));
        toast(LANG.shopping.added(groups.length), LANG.shopping.see, () => go('#/compra'));
      }
    }
  };
}

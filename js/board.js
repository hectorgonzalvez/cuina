// «La cuina ara»: the recipes in progress, split by what needs hands and what cooks on its own

import { cleanCooking, groupCooking, moveTo, readTimerKey, timerKey } from './cooking.js';
import { LANG } from './lang.js';
import { pickRecipe } from './picker.js';
import { findDurations, fmtMin } from './recipe.js';
import { allTimers, restoreTimers, stopTimers, timerText } from './timers.js';
import { escHtml, toast } from './ui.js';

export const COOKING_KEY = 'cuina-en-marxa';
const T = LANG.board;
const NEXT = 'M9 5l7 7-7 7', DONE = 'M5 13l5 5L19 7';
export const countText = secs => LANG.cook.count(secs < 60 ? `${secs} s` : fmtMin(secs / 60));

// get(id) → live recipe, live() → recipes, store → localStorage, checked and amounts → the ones of the
// recipe page, go(hash), start(id) asks for the quantity and starts a recipe, draw() shows the page again, ask(recipe) opens the diary
export function createBoard({ get, live, store, checked, amounts, go, start, draw, ask }) {
  let list = [];

  function load() {
    try { list = cleanCooking(JSON.parse(store.get(COOKING_KEY) || '[]')); } catch { list = []; }
    for (const e of list) {
      checked.set(e.id, new Set(e.checked));
      if (e.amount) amounts.set(e.id, e.amount);
    }
  }
  function save() {
    list = list.map(e => ({ ...e, amount: amounts.get(e.id) ?? null, checked: [...checked.get(e.id) || []] }));
    store.set(COOKING_KEY, JSON.stringify(list));
  }
  // The recipe may have been deleted or shortened meanwhile
  const active = () => list.filter(e => get(e.id)?.steps.length).map(e => ({ ...e, step: Math.min(e.step, get(e.id).steps.length - 1) }));
  const entry = id => active().find(e => e.id === id);

  function follow(id, step) {
    const old = list.find(e => e.id === id);
    if (old) list = list.map(e => e === old ? moveTo(e, step) : e);
    else list = [...list, { id, step, alone: false, updatedAt: Date.now() }];
    save();
  }
  function setAlone(id, alone) {
    list = list.map(e => e.id === id ? { ...e, alone, updatedAt: Date.now() } : e);
    save();
  }
  // Timers still running go on when a recipe is finished, but not when it is left
  function end(id, text, left = false) {
    const old = entry(id), stopped = left ? stopTimers(id) : [];
    if (!old) return;
    list = list.filter(e => e.id !== id);
    save();
    toast(text(get(id).name), LANG.undo, () => { list = [...list.filter(e => e.id !== id), old]; save(); restoreTimers(stopped); draw(); });
  }

  // ── View ───────────────────────────────────────────────────────────────────
  const clock = t => `<strong data-clock="${t.key}">${timerText(t.key)}</strong>`;
  function what(e) {
    const r = get(e.id);
    return `<span class="name"><b>${escHtml(r.name)}</b><small>${T.step(e.step + 1, r.steps.length)}</small></span><span>${escHtml(r.steps[e.step].text || LANG.cook.step(e.step + 1, r.steps.length))}</span>`;
  }
  function timer(t, e) {
    const { step } = readTimerKey(t.key), from = step === e.step ? '' : T.from(step + 1);
    return t.end <= Date.now() ? `<button class="ended" data-act="stop-timer" data-key="${t.key}">${T.ended(from)}</button>` : `<span class="count">${clock(t)} ${from}</span>`;
  }
  function handsRow({ entry: e, timers }) {
    const r = get(e.id), last = e.step === r.steps.length - 1;
    const idle = findDurations(r.steps[e.step].text).map(secs => [timerKey(e.id, e.step, secs), secs]).filter(([key]) => !timers.some(t => t.key === key));
    return `<li><div><button class="what" data-act="board-open" data-k="${e.id}">${what(e)}</button>
      <div class="row">${timers.map(t => timer(t, e)).join('')}${idle.map(([key, secs]) => `<button class="link" data-act="timer" data-key="${key}" data-secs="${secs}">${countText(secs)}</button>`).join('')}<button class="link" data-act="alone" data-k="${e.id}">${T.alone}</button></div></div>
      <button class="next" data-act="board-next" data-k="${e.id}" aria-label="${escHtml((last ? T.finish : T.next)(r.name))}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${last ? DONE : NEXT}"/></svg></button></li>`;
  }
  const waitingRow = ({ entry: e, timers: [first] }) => `<li><span class="left">${first ? clock(first) : ''}</span><div><button class="what" data-act="board-open" data-k="${e.id}">${what(e)}</button>
      ${e.alone ? `<button class="link" data-act="alone" data-k="${e.id}">${T.hands}</button>` : ''}</div></li>`;
  function view() {
    const { hands, waiting } = groupCooking(active(), allTimers());
    return `<nav class="bar"><button data-act="back">${LANG.back}</button></nav><div class="board"><h1>${T.title}</h1>
      ${hands.length ? `<h2>${T.now}</h2><ul>${hands.map(handsRow).join('')}</ul>` : ''}
      ${waiting.length ? `<section class="waiting"><h2>${T.waiting}</h2><ul>${waiting.map(waitingRow).join('')}</ul></section>` : ''}
      ${hands.length || waiting.length ? '' : `<p>${T.empty}</p>`}
      <button class="btn" data-act="board-add">${T.add}</button></div>`;
  }

  return {
    load, save, entry, follow, setAlone, end, view,
    ids: () => active().map(e => e.id),
    actions: {
      'board-open': b => go(`#/cuina/${b.dataset.k}/${entry(b.dataset.k).step + 1}`),
      'board-next': b => {
        const e = entry(b.dataset.k), r = get(e.id);
        if (e.step < r.steps.length - 1) { follow(e.id, e.step + 1); draw(); return; }
        end(e.id, T.finished);
        draw();
        ask(r);
      },
      alone: b => { setAlone(b.dataset.k, !entry(b.dataset.k).alone); draw(); },
      'board-add': () => pickRecipe({ title: T.pick, recipes: live().filter(r => r.steps.length && !entry(r.id)), onPick: r => start(r.id) })
    }
  };
}

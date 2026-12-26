// Page to give photos to many recipes in one go

import { LANG } from './lang.js';
import { compressPhoto } from './photo.js';
import { pickRecipe } from './picker.js';
import { coverOf, newId } from './recipe.js';
import { $, escHtml, loadPhotos, photoTag, setPhotoUrl, toast } from './ui.js';
import { guessRecipe } from './words.js';

const T = LANG.desk;
const waiting = [];                // photos not saved yet: { id, blob, file, recipeId, guessed }
let files = [], total = 0, saving = false;

export const hasPhotosWaiting = () => waiting.length > 0 || files.length > 0;
export const withoutPhoto = recipes => recipes.filter(r => !coverOf(r)).length;

// live() → recipes, get(id) → live recipe, saveAll(recipes, photos)
export function createDesk({ live, get, saveAll }) {
  const ready = () => waiting.filter(p => get(p.recipeId));

  function view() {
    return `<nav class="bar"><button data-act="back">${LANG.back}</button></nav><div class="page narrow"><h1>${T.title}</h1>
      <p>${T.intro}</p><p><strong id="desk-left"></strong></p>
      <label class="btn main">${T.choose}<input type="file" id="desk-files" accept="image/*" multiple></label>
      <p id="desk-status" role="status" hidden></p>
      <ul id="desk" class="photos-edit">${waiting.map(card).join('')}</ul>
      <div class="savebar one"><button class="btn main" data-act="desk-save"></button></div></div>`;
  }
  function card(p) {
    const r = get(p.recipeId);
    return `<li id="desk-${p.id}"><div class="thumb">${photoTag(p.id)}</div>
      <button class="btn small ${r ? 'chosen' : ''}" data-act="desk-pick" data-k="${p.id}">${r ? escHtml(r.name) : T.pick}</button>
      <small>${r ? p.guessed ? T.guessed : '' : escHtml(p.file)}</small>
      <button class="btn small" data-act="desk-drop" data-k="${p.id}">${T.drop}</button></li>`;
  }
  // Status and button. The cards are drawn one by one, so the page does not jump while photos arrive.
  function drawStatus() {
    if (!$('#desk')) return;
    const count = ready().length, button = $('[data-act="desk-save"]');
    $('#desk-left').textContent = T.left(withoutPhoto(live()));
    $('#desk-status').textContent = files.length ? T.working(total - files.length + 1, total) : '';
    $('#desk-status').hidden = !files.length;
    button.textContent = saving ? T.saving : T.save(count);
    button.disabled = saving || !count;
    button.parentElement.hidden = !waiting.length;
  }
  function redraw(p) {
    $(`#desk-${p.id}`).outerHTML = card(p);
    loadPhotos($('#desk'));
    drawStatus();
  }

  // One at a time: many big photos at once could fill the memory of the phone
  async function add(list) {
    const running = files.length > 0, bad = [];
    files.push(...list); total = running ? total + list.length : list.length;
    if (running) return;
    while (files.length) {
      drawStatus();
      const file = files[0];
      try {
        const p = { id: newId(), blob: await compressPhoto(file, 'plat'), file: file.name };
        p.recipeId = guessRecipe(file.name, live())?.id || '';
        p.guessed = !!p.recipeId;
        setPhotoUrl(p.id, p.blob);
        waiting.push(p);
        if ($('#desk')) { $('#desk').insertAdjacentHTML('beforeend', card(p)); loadPhotos($('#desk')); }
      } catch (err) { console.error(err); bad.push(file.name); }
      files.shift();
    }
    drawStatus();
    if (bad.length) toast(bad.length === 1 ? LANG.form.badPhoto(bad[0]) : T.bad(bad.length));
  }
  async function savePhotos() {
    const list = ready(), changed = new Map();
    if (saving || !list.length) return;
    for (const p of list) {
      const r = changed.get(p.recipeId) || get(p.recipeId);
      changed.set(r.id, { ...r, photos: [...r.photos, { id: p.id, kind: 'plat' }], updatedAt: Date.now() });
    }
    saving = true; drawStatus();
    const ok = await saveAll([...changed.values()], list.map(({ id, blob }) => ({ id, blob })));
    saving = false;
    if (ok) {
      list.forEach(remove);
      toast(T.saved(list.length));
    }
    drawStatus();
  }
  function remove(p) {
    waiting.splice(waiting.indexOf(p), 1);
    $(`#desk-${p.id}`)?.remove();
  }
  const find = b => waiting.find(p => p.id === b.dataset.k);

  document.addEventListener('change', e => {
    if (e.target.id !== 'desk-files') return;
    const list = [...e.target.files];
    e.target.value = '';
    if (list.length) add(list);
  });
  return {
    view, drawStatus,
    actions: {
      'desk-pick': b => {
        const p = find(b);
        pickRecipe({
          title: T.pickTitle, extra: `<div class="peek">${photoTag(p.id)}</div>`, recipes: live(), first: r => !coverOf(r),
          onPick: r => { p.recipeId = r.id; p.guessed = false; if ($(`#desk-${p.id}`)) { redraw(p); $(`#desk-${p.id} button`).focus({ preventScroll: true }); } }
        });
      },
      'desk-drop': b => { if (!saving) { remove(find(b)); drawStatus(); } },
      'desk-save': savePhotos
    }
  };
}

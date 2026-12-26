// Form to add and edit recipes

import { LANG } from './lang.js';
import { parseRecipe } from './parse.js';
import { compressPhoto } from './photo.js';
import { PHOTO_KINDS, TYPES, cleanEmoji, cleanLine, minutes, newId, parseTags, photoIds, splitLines, suggestTags } from './recipe.js';
import { $, escHtml, loadPhotos, photoTag, setPhotoUrl, toast } from './ui.js';

const T = LANG.form;
let draft, pending, dirty, busy, onSave, root, others;

export const isDirty = () => !!draft && dirty;
export const closeForm = () => { draft = null; };

// recipe: the one to edit, or null for a new one. onSave(recipe, newPhotos) stores it.
// recipes: the stored ones, whose tags are suggested.
// shared: { title, text, url } sent from another app, to start a new recipe with.
export function openForm(el, recipe, isNew, save, recipes, shared) {
  root = el; onSave = save; others = recipes; pending = new Map(); dirty = false; busy = 0;
  draft = structuredClone(recipe) || {
    id: newId(), name: '', type: 'primeres', prep: null, cook: null, servings: null, ingredients: [], steps: [],
    tags: [], emoji: '', photos: [], notes: '', source: '', favorite: false, rating: 0, createdAt: 0, updatedAt: 0
  };
  if (shared) { draft.name = cleanLine(shared.title); draft.source = shared.url; dirty = true; }
  draw(isNew, isNew && !recipe);
  if (!shared) return;
  $('#f-paste').value = shared.text;
  if (shared.text) fill(); else toast(T.onlyLink);
}
function draw(isNew, canPaste) {
  if (!draft.steps.length) draft.steps.push({ text: '', photo: null });
  root.innerHTML = view(isNew, canPaste);
  drawSteps(); drawPhotos(); drawTags();
}

const field = (id, label, control, hint) =>
  `<div class="field"><label for="f-${id}">${label}</label>${hint ? `<small id="h-${id}">${hint}</small>` : ''}${control}</div>`;
const input = (id, value, attrs = '') => `<input id="f-${id}" value="${escHtml(value ?? '')}" autocomplete="off" ${attrs}>`;
const pickers = (act, extra = '') => `<label class="btn small camera">${T.camera}<input type="file" accept="image/*" capture="environment" data-pick="${act}" ${extra}></label>
  <label class="btn small">${T.file}<input type="file" accept="image/*" ${act === 'recipe' ? 'multiple' : ''} data-pick="${act}" ${extra}></label>`;

function view(isNew, canPaste) {
  return `<form id="form" class="page narrow" novalidate>
    <h1>${isNew ? T.add : T.edit}</h1>
    ${canPaste ? `${field('paste', T.paste, '<textarea id="f-paste" rows="3" aria-describedby="h-paste"></textarea>', T.pasteHint)}
    <button type="button" class="btn" data-form="fill">${T.fill}</button>` : ''}
    ${field('name', T.name, input('name', draft.name, 'required'))}
    ${field('type', T.type, `<select id="f-type">${TYPES.map(k => `<option value="${k}" ${k === draft.type ? 'selected' : ''}>${LANG.typeOne[k]}</option>`).join('')}</select>`)}
    <div class="trio">
      ${field('prep', T.prep, input('prep', draft.prep, 'type="number" min="0" inputmode="numeric"'))}
      ${field('cook', T.cook, input('cook', draft.cook, 'type="number" min="0" inputmode="numeric"'))}
      ${field('servings', T.servings, input('servings', draft.servings, 'type="number" min="1" max="100" inputmode="numeric"'))}
    </div>
    ${field('ingredients', T.ingredients, `<textarea id="f-ingredients" rows="8" aria-describedby="h-ingredients" placeholder="${escHtml(T.ingredientsExample)}">${escHtml(draft.ingredients.join('\n'))}</textarea>`, T.ingredientsHint)}
    <fieldset><legend>${T.steps}</legend><small>${T.stepsHint}</small><ol id="steps" class="steps-edit"></ol>
      <button type="button" class="btn small" data-form="add-step">${T.addStep}</button></fieldset>
    <fieldset><legend>${T.photos}</legend><small>${T.photosHint}</small><ul id="photos" class="photos-edit"></ul>
      <div class="row">${pickers('recipe')}</div></fieldset>
    ${field('tags', T.tags, `${input('tags', draft.tags.join(', '), 'aria-describedby="h-tags" autocapitalize="none"')}
      <div id="tag-options" class="row" role="group" aria-label="${T.tagOptions}"></div>`, T.tagsHint)}
    ${field('emoji', T.emoji, input('emoji', draft.emoji, 'class="tiny"'))}
    ${field('notes', T.notes, `<textarea id="f-notes" rows="3">${escHtml(draft.notes)}</textarea>`)}
    ${field('source', T.source, input('source', draft.source, 'aria-describedby="h-source"'), T.sourceHint)}
    <div class="savebar"><button type="button" class="btn" data-act="back">${T.cancel}</button><button class="btn main" id="save">${T.save}</button></div>
  </form>`;
}

function drawSteps(focus) {
  $('#steps').innerHTML = draft.steps.map((s, i) => `<li>
    <textarea data-step="${i}" rows="3" aria-label="${T.step(i + 1)}">${escHtml(s.text)}</textarea>
    ${s.photo ? `<div class="thumb">${photoTag(s.photo)}</div>` : ''}
    <div class="row">${s.photo ? `<button type="button" class="btn small" data-form="drop-step-photo" data-i="${i}">${T.removePhoto}</button>` : pickers('step', `data-i="${i}"`)}
      <span class="push"></span>
      ${i ? `<button type="button" class="btn small" data-form="up" data-i="${i}" aria-label="${T.up(i + 1)}">↑</button>` : ''}
      ${draft.steps.length > 1 ? `<button type="button" class="btn small" data-form="drop-step" data-i="${i}" aria-label="${T.removeStep(i + 1)}">×</button>` : ''}</div>
  </li>`).join('');
  loadPhotos($('#steps'));
  if (focus != null) $(`[data-step="${focus}"]`)?.focus();
}
function drawPhotos() {
  $('#photos').innerHTML = draft.photos.map((p, i) => `<li><div class="thumb">${photoTag(p.id)}</div>
    <select data-kind="${i}" aria-label="${T.kind}">${PHOTO_KINDS.map(k => `<option value="${k}" ${k === p.kind ? 'selected' : ''}>${LANG.photoKinds[k]}</option>`).join('')}</select>
    <button type="button" class="btn small" data-form="drop-photo" data-i="${i}">${T.removePhoto}</button></li>`).join('');
  loadPhotos($('#photos'));
}

// The first suggestion is marked when Enter would take it
function drawTags() {
  const { partial, tags } = suggestTags($('#f-tags').value, others);
  $('#tag-options').innerHTML = tags.map((t, i) =>
    `<button type="button" class="btn small ${partial && !i ? 'first' : ''}" data-tag="${escHtml(t)}">${escHtml(t)}</button>`).join('');
}
function addTag(tag) {
  const el = $('#f-tags');
  el.value = `${[...suggestTags(el.value, others).done, tag].join(', ')}, `;
  dirty = true;
  drawTags();
  el.focus();
}

// The original file is kept until saving, so changing the kind can compress it again
async function addPhoto(file, kind) {
  const id = newId(), blob = await compressPhoto(file, kind);
  pending.set(id, { blob, file });
  setPhotoUrl(id, blob);
  return id;
}
async function working(task) {
  const btn = $('#save');
  busy++; btn.disabled = true; btn.textContent = T.working;
  try { await task(); } finally {
    if (!--busy && btn.isConnected) { btn.disabled = false; btn.textContent = T.save; }
  }
}
async function pick(target) {
  const mine = draft, files = [...target.files], step = target.dataset.pick === 'step' ? mine.steps[target.dataset.i] : null;
  target.value = '';
  await working(async () => {
    for (const file of files) {
      try {
        const id = await addPhoto(file, step ? 'pas' : 'plat');
        if (draft !== mine) return;
        if (step) step.photo = id; else mine.photos.push({ id, kind: 'plat' });
        dirty = true;
      } catch (err) { console.error(err); toast(T.badPhoto(file.name)); }
    }
    if (step) drawSteps(); else drawPhotos();
  });
}
async function changeKind(select) {
  const mine = draft, photo = mine.photos[select.dataset.kind], file = pending.get(photo.id)?.file;
  const resize = file && (photo.kind === 'pagina') !== (select.value === 'pagina');
  photo.kind = select.value;
  if (!resize) return;
  await working(async () => {
    const id = await addPhoto(file, photo.kind);
    if (draft === mine) { photo.id = id; drawPhotos(); }
  });
}

// The recipe as it is written in the form now
function readForm() {
  const value = id => $(`#f-${id}`).value, servings = minutes(value('servings'));
  return {
    ...draft, name: cleanLine(value('name')), type: value('type'), prep: minutes(value('prep')), cook: minutes(value('cook')),
    servings: servings && Math.min(servings, 100), ingredients: splitLines(value('ingredients')),
    steps: draft.steps.map(s => ({ text: cleanLine(s.text), photo: s.photo })).filter(s => s.text || s.photo),
    tags: parseTags(value('tags')), emoji: cleanEmoji(value('emoji')), notes: value('notes').trim(), source: cleanLine(value('source'))
  };
}
// Fills the form from the pasted text. Fields the text does not mention stay as they were.
function fill() {
  const text = $('#f-paste').value;
  if (!text.trim() || busy) return;
  const found = parseRecipe(text), before = readForm();
  if (!found.ingredients.length && !found.steps.length) { toast(T.fillNothing); return; }
  const given = Object.entries(found).filter(([, v]) => Array.isArray(v) ? v.length : v);
  const show = recipe => {
    draft = recipe;
    draw(true, true);
    $('#f-paste').value = text;
  };
  show({ ...before, ...Object.fromEntries(given), steps: found.steps.length ? found.steps.map(s => ({ text: s, photo: null })) : before.steps });
  dirty = true;
  $('#f-name').scrollIntoView({ block: 'center' });
  if (!found.name) $('#f-name').focus({ preventScroll: true });
  const mine = draft;
  toast(found.ingredients.length && found.steps.length ? T.filled(found.ingredients.length, found.steps.length) : T.fillPartial,
    LANG.undo, () => { if (draft === mine) show(before); });
}

async function submit() {
  if (busy) return;
  const now = Date.now(), recipe = { ...readForm(), createdAt: draft.createdAt || now, updatedAt: now };
  if (!recipe.name) { toast(T.needName); $('#f-name').focus(); return; }
  const used = new Set(photoIds(recipe));
  await working(async () => {
    const ok = await onSave(recipe, [...pending].filter(([id]) => used.has(id)).map(([id, p]) => ({ id, blob: p.blob })));
    if (ok) dirty = false;
  });
}

document.addEventListener('submit', e => { if (e.target.id === 'form') { e.preventDefault(); submit(); } });
document.addEventListener('input', e => {
  if (!draft || !e.target.closest('#form') || e.target.type === 'file') return;
  dirty = true;
  if (e.target.dataset.step) draft.steps[e.target.dataset.step].text = e.target.value;
  if (e.target.id === 'f-tags') drawTags();
});
document.addEventListener('change', e => {
  if (!draft) return;
  if (e.target.dataset.pick) pick(e.target);
  else if (e.target.dataset.kind) changeKind(e.target);
});
document.addEventListener('keydown', e => {
  if (!draft || e.key !== 'Enter' || e.target.id !== 'f-tags' || e.isComposing) return;
  const { partial, tags } = suggestTags(e.target.value, others);
  if (partial && tags.length) { e.preventDefault(); addTag(tags[0]); }
});
// Keeps the phone keyboard open while a suggestion is tapped
document.addEventListener('pointerdown', e => { if (e.target.closest('[data-tag]')) e.preventDefault(); });
document.addEventListener('paste', e => {
  if (!draft || !e.target.dataset?.step) return;
  const lines = splitLines(e.clipboardData.getData('text'));
  if (lines.length < 2) return;
  e.preventDefault();
  const el = e.target, i = Number(el.dataset.step), step = draft.steps[i];
  const before = el.value.slice(0, el.selectionStart), after = el.value.slice(el.selectionEnd);
  step.text = before + lines[0];
  lines[lines.length - 1] += after;
  draft.steps.splice(i + 1, 0, ...lines.slice(1).map(text => ({ text, photo: null })));
  dirty = true;
  drawSteps(i + lines.length - 1);
});
document.addEventListener('click', e => {
  const tag = e.target.closest('[data-tag]');
  if (tag && draft) { addTag(tag.dataset.tag); return; }
  const b = e.target.closest('[data-form]');
  if (!b || !draft) return;
  if (b.dataset.form === 'fill') { fill(); return; }
  const i = Number(b.dataset.i), steps = draft.steps;
  dirty = true;
  if (b.dataset.form === 'add-step') drawSteps(steps.push({ text: '', photo: null }) - 1);
  if (b.dataset.form === 'drop-step') { steps.splice(i, 1); drawSteps(Math.min(i, steps.length - 1)); }
  if (b.dataset.form === 'up') { steps.splice(i - 1, 0, ...steps.splice(i, 1)); drawSteps(i - 1); }
  if (b.dataset.form === 'drop-step-photo') { steps[i].photo = null; drawSteps(i); }
  if (b.dataset.form === 'drop-photo') { draft.photos.splice(i, 1); drawPhotos(); }
});

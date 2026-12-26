// Small helpers shared by the views

import { getPhoto } from './db.js';
import { LANG } from './lang.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// ── Photos ───────────────────────────────────────────────────────────────────
// <img data-photo="id"> gets its picture from the database when it comes near the screen
const urls = new Map();
export function setPhotoUrl(id, blob) {
  if (!urls.has(id)) urls.set(id, URL.createObjectURL(blob));
  return urls.get(id);
}
async function load(img) {
  const id = img.dataset.photo;
  if (!urls.has(id)) {
    const blob = await getPhoto(id).catch(() => null);
    if (!blob) return;
    setPhotoUrl(id, blob);
  }
  img.src = urls.get(id);
}
const near = new IntersectionObserver(entries => entries.forEach(e => {
  if (e.isIntersecting) { near.unobserve(e.target); load(e.target); }
}), { rootMargin: '400px' });
export const loadPhotos = root => root.querySelectorAll('img[data-photo]:not([src])').forEach(img => near.observe(img));
export const photoTag = (id, alt = '') => `<img data-photo="${escHtml(id)}" alt="${escHtml(alt)}">`;

// ── Messages ─────────────────────────────────────────────────────────────────
let hideToast;
export function toast(text, action, onAction) {
  const box = $('#toast');
  box.innerHTML = `<span>${escHtml(text)}</span>${action ? `<button>${escHtml(action)}</button>` : ''}`;
  if (action) $('button', box).onclick = () => { box.hidden = true; onAction(); };
  box.hidden = false;
  clearTimeout(hideToast);
  hideToast = setTimeout(() => { box.hidden = true; }, action ? 10000 : 5000);
}

export function showDialog(html, buttons = '') {
  const d = $('#dialog');
  d.innerHTML = `${html}<div class="row foot"><button class="btn" data-act="close">${LANG.close}</button>${buttons}</div>`;
  loadPhotos(d);
  if (!d.open) d.showModal();
}

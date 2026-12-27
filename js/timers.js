// Kitchen timers. Several can run at once and they go on while you change page or load the app again.

import { cleanTimers, readTimerKey } from './cooking.js';
import { LANG } from './lang.js';
import { fmtClock } from './recipe.js';
import { $, escHtml } from './ui.js';

const STORE = 'cuina-temps';
const timers = new Map(); // key → { key, label, end, rung }
let audio, tick;
let covered = [];         // recipes whose timers the page already shows
let onEnd = () => {};

export const allTimers = () => [...timers.values()];
export const whenTimerEnds = fn => { onEnd = fn; };
export function coverTimers(ids) { covered = ids; draw(); }
export function loadTimers() {
  try { restoreTimers(cleanTimers(JSON.parse(localStorage.getItem(STORE) || '[]'))); } catch { /* no timers then */ }
}
export function restoreTimers(list) {
  list.forEach(t => timers.set(t.key, t));
  changed();
}
function changed() {
  if (timers.size) tick ||= setInterval(update, 500); else { clearInterval(tick); tick = null; }
  try { localStorage.setItem(STORE, JSON.stringify(allTimers())); } catch { /* they still work until the app closes */ }
  draw();
}
// Browsers only allow sound that starts from a tap, so it gets ready in one
function readySound() {
  audio ||= new AudioContext();
  audio.resume();
}
document.addEventListener('click', () => { if (timers.size) readySound(); });

export const timerText = key => {
  const t = timers.get(key);
  if (!t) return '';
  const left = Math.max(0, Math.ceil((t.end - Date.now()) / 1000));
  return left ? fmtClock(left) : LANG.timer.done;
};

export function toggleTimer(key, label, secs) {
  if (timers.has(key)) return stopTimer(key);
  readySound();
  timers.set(key, { key, label, end: Date.now() + secs * 1000, rung: 0 });
  changed();
}
export function stopTimer(key) {
  timers.delete(key);
  changed();
}
export function stopTimers(recipeId) {
  const own = allTimers().filter(t => readTimerKey(t.key).id === recipeId);
  own.forEach(t => stopTimer(t.key));
  return own;
}

function update() {
  let ended = false;
  for (const t of timers.values()) {
    // Rings every 3 seconds, for one minute at most
    if (Date.now() >= t.end + t.rung * 3000 && t.rung < 20) { ended ||= !t.rung; t.rung++; ring(); }
  }
  if (ended) onEnd();
  document.querySelectorAll('[data-clock]').forEach(el => { el.textContent = timerText(el.dataset.clock); });
}
function ring() {
  navigator.vibrate?.([300, 150, 300]);
  if (audio?.state !== 'running') return; // no tap yet since the app was loaded
  [0, 0.25, 0.5].forEach(at => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.4, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + 0.2);
  });
}
function draw() {
  $('#timers').innerHTML = [...timers].filter(([key]) => !covered.includes(readTimerKey(key).id)).map(([key, t]) =>
    `<div><strong data-clock="${escHtml(key)}">${timerText(key)}</strong><span>${escHtml(t.label)}</span><button data-act="stop-timer" data-key="${escHtml(key)}" aria-label="${LANG.timer.stop}">×</button></div>`).join('');
}

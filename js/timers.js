// Kitchen timers. Several can run at once and they go on while you change page.

import { LANG } from './lang.js';
import { fmtClock } from './recipe.js';
import { $, escHtml } from './ui.js';

const timers = new Map(); // key → { label, end, rung }
let audio, tick;

export const timerText = key => {
  const t = timers.get(key);
  if (!t) return '';
  const left = Math.max(0, Math.ceil((t.end - Date.now()) / 1000));
  return left ? fmtClock(left) : LANG.timer.done;
};

export function toggleTimer(key, label, secs) {
  if (timers.has(key)) return stopTimer(key);
  // Browsers only allow sound that starts from a tap, so it gets ready here
  audio ||= new AudioContext();
  audio.resume();
  timers.set(key, { label, end: Date.now() + secs * 1000, rung: 0 });
  tick ||= setInterval(update, 500);
  draw();
}
export function stopTimer(key) {
  timers.delete(key);
  if (!timers.size) { clearInterval(tick); tick = null; }
  draw();
}

function update() {
  for (const t of timers.values()) {
    // Rings every 3 seconds, for one minute at most
    if (Date.now() >= t.end + t.rung * 3000 && t.rung < 20) { t.rung++; ring(); }
  }
  document.querySelectorAll('[data-clock]').forEach(el => { el.textContent = timerText(el.dataset.clock); });
}
function ring() {
  navigator.vibrate?.([300, 150, 300]);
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
  $('#timers').innerHTML = [...timers].map(([key, t]) =>
    `<div><strong data-clock="${escHtml(key)}">${timerText(key)}</strong><span>${escHtml(t.label)}</span><button data-act="stop-timer" data-key="${escHtml(key)}" aria-label="${LANG.timer.stop}">×</button></div>`).join('');
}

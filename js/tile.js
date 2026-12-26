// Draws a ceramic tile from a text. The same text always gives the same tile.

export const TYPE_COLOR = { primeres: '#2246A8', segones: '#23704F', postres: '#E9A81C', beures: '#0E7C86', altres: '#6B3A66' };
const BLUE = '#2246A8', HONEY = '#E9A81C', WHITE = '#FBFCFE';
const cache = new Map();

export function tileStyle(seed, type = 'primeres') {
  let h = 7;
  for (const ch of seed) h = Math.imul(h, 31) + ch.codePointAt(0) >>> 0;
  h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d) >>> 0;
  const key = [(h >>> 4) % 4, (h >>> 10) % 4, (h >>> 16) % 3, TYPE_COLOR[type]];
  if (!cache.has(key.join())) cache.set(key.join(), draw(...key));
  return cache.get(key.join());
}

// One quarter of the motif, turned four times around the centre
function draw(a, b, d, c) {
  const y = c === HONEY ? BLUE : HONEY, l = c + '55';
  const corner = [
    `<path d="M0 0H26A26 26 0 0 1 0 26Z" fill="${c}"/><path d="M0 0H12A12 12 0 0 1 0 12Z" fill="${y}"/>`,
    `<path d="M0 0H34L0 34Z" fill="${c}"/><path d="M0 0H15L0 15Z" fill="${WHITE}"/>`,
    `<path d="M0 0H36A36 36 0 0 1 0 36Z" fill="${l}"/><path d="M0 0H22A22 22 0 0 1 0 22Z" fill="${c}"/>`,
    `<path d="M0 0H30V8H8V30H0Z" fill="${c}"/><path d="M12 12H22L12 22Z" fill="${y}"/>`][a];
  const middle = [
    `<path d="M50 50C32 46 24 34 24 24C34 24 46 32 50 50Z" fill="${c}"/><path d="M50 50C44 36 45 26 50 18C55 26 56 36 50 50Z" fill="${y}"/>`,
    `<path d="M50 16L58 42L50 50L42 42Z" fill="${c}"/><path d="M29 29L45 38L50 50L38 45Z" fill="${l}"/>`,
    `<path d="M50 50V22A28 28 0 0 0 22 50Z" fill="${l}"/><path d="M50 50C36 50 30 42 30 30C42 30 50 36 50 50Z" fill="${c}"/>`,
    `<path d="M50 24L63 37L50 50L37 37Z" fill="${c}"/><path d="M50 31L56 37L50 43L44 37Z" fill="${WHITE}"/>`][b];
  const edge = [
    `<circle cx="50" cy="0" r="9" fill="${y}"/>`,
    `<path d="M40 0H60L50 11Z" fill="${c}"/>`,
    `<path d="M36 0A14 14 0 0 0 64 0Z" fill="${l}"/>`][d];
  const turns = [0, 90, 180, 270].map(r => `<g transform="rotate(${r} 50 50)">${corner}${edge}${middle}</g>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#F3F6FC"/>${turns}<circle cx="50" cy="50" r="6" fill="${WHITE}"/><rect x=".5" y=".5" width="99" height="99" fill="none" stroke="#C9D2E6"/></svg>`;
  return `background-image:url(&quot;data:image/svg+xml,${encodeURIComponent(svg).replace(/[()']/g, x => '%' + x.charCodeAt(0).toString(16))}&quot;)`;
}

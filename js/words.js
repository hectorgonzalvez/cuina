// Compares words whatever their accents, plurals and local names. No DOM, so it can be tested with Node.

export const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Names of the same food, without accents. The first one stands for the whole group.
// «pimentón» is left out on purpose: in Spanish it is the spice, not the vegetable.
const SAME = [
  'tomata tomates tomaquet tomaquets tomate tomaca tomaques',
  'llimo llimons llimona llimones llima llimes limon limones',
  'pebrera pebreres pebrot pebrots pimento pimentons pimiento pimientos',
  'alberginia alberginies albergina albergines berenjena berenjenas',
  'tomello farigola timo tomillo',
  'romer romani romero',
  'ametla ametles ametlla ametlles almendra almendras',
  'carlota carlotes safanoria safanories pastenaga pastenagues pastanaga pastanagues zanahoria zanahorias',
  'carabassa carabasses carbassa carbasses calabaza calabazas'
].map(line => line.split(' '));
const SAME_COLOUR = ['roig roja rojos roges vermell vermella vermells vermelles rojo rojas'.split(' ')];
const toMap = groups => new Map(groups.flatMap(g => g.map(w => [w, g[0]])));
const foods = toMap(SAME), colours = toMap(SAME_COLOUR);

const split = text => fold(text).split(/[^\p{L}\d]+/u).filter(Boolean);
export function stem(w) {
  if (w === 'ous') return 'ou';
  if (w === 'platans') return 'platan';
  return w.length < 4 ? w : w.replace(/(?:ques|ca)$/, 'c').replace(/(?:gues|ga)$/, 'g').replace(/(?:ges|ja)$/, 'j').replace(/([aeio])ns$/, '$1').replace(/(?:es|as|a|e|s)$/, '');
}
// "Cebes tendres" and "ceba tendra" give the same list, and so do "pebrots vermells" and "pebrera roja"
export const wordsOf = text => split(text).map(w => foods.get(w) || colours.get(w) || stem(w));

// ── Search ───────────────────────────────────────────────────────────────────
// Text to search in: as written, followed by the group of each word that has one ("=tomata")
export function searchable(text) {
  const groups = new Set(split(text).map(w => foods.get(w)).filter(Boolean));
  return `${fold(text)} ${[...groups].map(g => `=${g}`).join(' ')}`;
}
// A word being typed already finds its group: "tomaq" → "=tomata"
export function matcher(word) {
  const w = fold(word), groups = w.length < 4 ? [] : SAME.filter(g => g.some(x => x.startsWith(w))).map(g => `=${g[0]}`);
  return text => text.includes(w) || groups.some(g => text.includes(g));
}

// ── File names ───────────────────────────────────────────────────────────────
const FILLER = new Set(wordsOf('a al als amb d de del dels e el els en i l la les lo los o per un una y con de con para foto photo img image imatge imagen whatsapp dsc screenshot copia web'));
const telling = text => new Set(wordsOf(text).filter(w => !FILLER.has(w) && !/^\d+$/.test(w)));

// The recipe a file name speaks about ("pollastre-taronja.jpg"), or null if it is not clear
export function guessRecipe(fileName, recipes) {
  const file = telling(fileName.replace(/\.\w+$/, ''));
  if (!file.size) return null;
  let best = null, top = 0, tie = false;
  for (const r of recipes) {
    const name = telling(r.name), common = [...file].filter(w => name.has(w)).length, score = 2 * common / (file.size + name.size);
    if (score > top) { best = r; top = score; tie = false; } else if (score === top) tie = true;
  }
  return top >= 0.6 && !tie ? best : null;
}

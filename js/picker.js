// Dialog to choose a recipe, shared by the menu and the photos page

import { LANG } from './lang.js';
import { cleanLine, coverOf, queryRecipes } from './recipe.js';
import { tileStyle } from './tile.js';
import { $, escHtml, loadPhotos, photoTag, showDialog } from './ui.js';

const T = LANG.picker, MOST = 40;
let open = null;

export const mini = r => `<span class="mini" style="${tileStyle(r.name, r.type)}">${r.photos && coverOf(r) ? photoTag(coverOf(r)) : ''}</span>`;

// onPick(recipe). With `free`, a dish that has no recipe can be written too, and arrives as { name }.
// `first(recipe)` says which recipes go before the rest.
export function pickRecipe({ title, extra = '', recipes, first = () => false, free = false, onPick }) {
  open = { recipes, first, free, onPick };
  showDialog(`<h2>${escHtml(title)}</h2>${extra}<input class="search" id="pick-q" type="search" placeholder="${T.search}" aria-label="${T.search}" autocomplete="off"><ul id="pick-list" class="pick"></ul>`);
  draw();
  $('#pick-q').focus();
}
function draw() {
  const q = $('#pick-q').value, found = queryRecipes(open.recipes, { q }), name = cleanLine(q);
  const list = [...found.filter(open.first), ...found.filter(r => !open.first(r))];
  $('#pick-list').innerHTML = `${open.free && name ? `<li><button data-act="pick-free"><span class="mini"></span><span>${escHtml(T.free(name))}</span></button></li>` : ''}
    ${list.slice(0, MOST).map(r => `<li><button data-act="pick" data-k="${r.id}">${mini(r)}<span>${escHtml(r.name)}</span></button></li>`).join('')}
    ${list.length > MOST ? `<li><small>${T.more(list.length - MOST)}</small></li>` : ''}${list.length ? '' : `<li><small>${T.none}</small></li>`}`;
  $('#pick-list').scrollTop = 0;
  loadPhotos($('#pick-list'));
}
document.addEventListener('input', e => { if (e.target.id === 'pick-q') draw(); });

function pick(recipe) {
  $('#dialog').close();
  if (recipe) open.onPick(recipe);
}
export const pickerActions = {
  pick: b => pick(open.recipes.find(r => r.id === b.dataset.k)),
  'pick-free': () => pick({ name: cleanLine($('#pick-q').value) })
};

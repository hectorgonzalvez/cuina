// Turns the text of a whole recipe into its fields, with plain rules. Understands Valencian and Spanish.
// Whatever it cannot place goes to the notes, so nothing pasted is lost.

import { NUM, TYPES, UNIT, cleanLine, fold, minutes, parseTags } from './recipe.js';

const PEOPLE = '(?:persones?|personas?|racions?|racio|raciones|porcions?|porcio|porciones|comensals?|comensales)';
const INGREDIENTS = /^(?:llista d['’]ingredients|lista de ingredientes|ingredients?|ingredientes?)(?![\p{L}])/u;
const STEPS = new RegExp(`^(?:(?:modo|manera|forma) de (?:preparacion?|elaboracion?|fer(?:-ho|-la|-lo)?|hacerl[oa])|pas a pas|paso a paso|passos(?: a seguir)?|pasos(?: a seguir)?
  |com (?:es fa|fer-ho|fer-la|fer-lo)|como (?:se hace|hacerl[oa])|(?:preparacion?|elaboracion?)(?: pas a pas| paso a paso)?|instruccions|instrucciones|metode|metodo|procediment|procedimiento)(?![\\p{L}])`.replace(/\n\s*/g, ''), 'u');
const NOTES = /^(?:notes?|notas?|consells?|consejos?|trucs?|trucos?|observacions|observaciones|suggeriments?|sugerencias?)(?![\p{L}])/u;

const LABELS = [
  ['prep', /^(?:temps|tiempo) (?:de )?(?:preparacion?|elaboracion?)/],
  ['cook', /^(?:(?:temps|tiempo) (?:de )?(?:coccion?|cuinat|cocinado|forn|horno)|coccion?)/],
  ['total', /^(?:(?:temps|tiempo|duracion?|durada)(?: total)?|total)/],
  ['servings', /^(?:(?:nombre|numero) de )?(?:racions|raciones|porcions|porciones|comensals|comensales|persones|personas)/],
  ['source', /^(?:font|fuente|origen|autora?)/],
  ['tags', /^(?:etiquetes|etiquetas|tags)/],
  ['type', /^(?:tipus(?: de plat)?|tipo(?: de plato)?|categoria|plat|plato)/],
  ['name', /^(?:nom|nombre|titol|titulo|recepta|receta)/]
];
const TYPE_WORDS = { primeres: /^(?:primer|entrant|entrante)/, segones: /^(?:segon|segundo|principal)/, postres: /^(?:postre|dolc|dulce)/, beures: /^(?:begud|bebida|coctel)/ };

// ── Lines ────────────────────────────────────────────────────────────────────
const BULLET = /^(?:[-–—•*·▪▫◦‣►▢□☐✓✔]\s*(?=\S)|\p{Extended_Pictographic}️?\s*)/u;
const NUMBER = /^(?:(?:pas|paso)\s+\d{1,2}\s*(?:[.:)–-]\s*|$)|\d{1,2}\s*[.)ºª](?:-)?\s+|\d{1,2}\.-\s*|\d️?⃣\s*)/iu;

function toLine(raw) {
  let text = cleanLine(raw.replace(/\*\*|__|​/g, '')), emoji = '', bullet = false, number = false;
  if (/^#+\s/.test(text)) text = text.replace(/^#+\s+/, '');
  for (let m; (m = BULLET.exec(text));) {
    if (/\p{Extended_Pictographic}/u.test(m[0])) emoji ||= m[0].trim(); else bullet = true;
    text = text.slice(m[0].length);
  }
  const m = NUMBER.exec(text);
  if (m) { number = true; text = text.slice(m[0].length); }
  return { text, emoji, bullet, number };
}

const HAS_NUMBER = new RegExp(`^${NUM}`, 'u');
const ONLY_AMOUNT = new RegExp(`^${NUM}\\s*(?:${UNIT})?$`, 'u');
const looksIngredient = l => l.bullet || HAS_NUMBER.test(l.text) || /^(?:mitja|mig|media|medio|una?|unes|uns|unas|unos)\s/i.test(l.text);
const DETAIL = /^(?:dificultat|dificultad|calories|calorias|cuina|cocina|per|por)(?![a-z])/;
const looksStep = l => (l.text.length > 90 && !HAS_NUMBER.test(l.text)) || (/[.!]$/.test(l.text) && l.text.split(' ').length > (HAS_NUMBER.test(l.text) || l.bullet ? 4 : 1)) || /\p{Ll}{2}[.;] \p{Lu}/u.test(l.text) || (l.number && !HAS_NUMBER.test(l.text));

// "1 h 30 min", "45 minuts", "mitja hora", "10+20". A range gives its upper end.
export function parseMinutes(text) {
  const s = fold(text);
  const h = /(?:\d+\s*[-–a]\s*)?(\d+(?:[.,]\d+)?)\s*(?:h|hora|hores|horas)(?![a-z])/.exec(s);
  const m = /(?:\d+\s*[-–a]\s*)?(\d+)\s*(?:m|min|minuts?|minutos?|['′])(?![a-z])/.exec(s) || (h && /h\s*(\d{1,2})(?!\d)/.exec(s));
  const half = /(?:mitja|media)(?: hora)?/.test(s) ? 30 : 0;
  return minutes((h ? Number(h[1].replace(',', '.')) * 60 : 0) + (m ? Number(m[1]) : 0) + half);
}
const isDuration = text => !!parseMinutes(text) &&
  !fold(text).replace(/hora|hores|horas|minuts?|minutos?|min|mitja|media|aprox\w*|\d|[hmiy]|[\s.,:+–'′()-]/g, '');

// ── Sections ─────────────────────────────────────────────────────────────────
// Returns { kind, rest } when the line is a heading; `rest` is what follows it on the same line
function heading(text) {
  const f = fold(text);
  for (const [kind, re] of [['ingredients', INGREDIENTS], ['steps', STEPS], ['notes', NOTES]]) {
    const m = re.exec(f);
    if (!m) continue;
    const after = text.slice(m[0].length), who = new RegExp(`^\\s*[(:,-]?\\s*(?:(?:per a|per|para)\\s+)?(?:unes\\s+|unas\\s+)?\\d+(?:\\s*[-–ao]\\s*\\d+)?\\s*${PEOPLE}\\s*\\)?`).exec(fold(after));
    const rest = who && kind === 'ingredients' ? after.slice(who[0].length) : after;
    if (kind === 'steps' && isDuration(rest)) return null;
    if (/^\s*[:.\-–]?\s*$/.test(rest)) return { kind, rest: '', who: who?.[0] };
    if (/^\s*:/.test(rest)) return { kind, rest: cleanLine(rest.replace(/^\s*:/, '')), who: who?.[0] };
  }
  return null;
}
function label(text) {
  const f = fold(text);
  for (const [key, re] of LABELS) {
    const m = re.exec(f);
    if (!m) continue;
    const after = text.slice(m[0].length);
    if (/^\s*$/.test(after)) return { key, value: '' };
    if (/^\s*:/.test(after)) return { key, value: cleanLine(after.replace(/^\s*:/, '')) };
    if (['prep', 'cook', 'total'].includes(key) && isDuration(after)) return { key, value: after };
    if (key === 'servings' && /^\s*\d+$/.test(after)) return { key, value: after };
  }
  const m = STEPS.exec(f), after = m && text.slice(m[0].length);
  return m && isDuration(after) ? { key: 'prep', value: after } : null;
}
function peopleIn(text) {
  const m = new RegExp(`(\\d+)(?:\\s*[-–ao]\\s*\\d+)?\\s*${PEOPLE}(?![a-z])`).exec(fold(text));
  return m ? Number(m[1]) : null;
}

const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
const isSubtitle = text => /:$/.test(text) || (/^(?:per a|per al|per als|para)\s/i.test(text) && text.length < 45 && !/[\d.,]/.test(text));
// Commas between ingredients, not those inside a number or brackets
const splitCommas = text => text.replace(/\.$/, '').split(/,(?!\d)\s*(?![^()]*\))/).map(cleanLine).filter(Boolean);
const splitSentences = text => text.split(/(?<=\p{Ll}{2}[.!)])\s+(?=\p{Lu})/u);

export function parseRecipe(input) {
  const out = { name: '', type: null, prep: null, cook: null, servings: null, ingredients: [], steps: [], tags: [], emoji: '', notes: [], source: '' };
  // Details written in a row ("45 min | 4 persones") and steps numbered within a paragraph get their own line
  const lines = String(input || '').normalize('NFC').split(/\r?\n/)
    .flatMap(l => /^\s*\|.*\|\s*$/.test(l) ? [l] : l.split(/\s[|·•]\s/))
    .flatMap(l => /^\s*1[.)]\s/.test(l) ? l.split(/\s(?=\d{1,2}[.)]\s+\p{Lu})/u) : [l])
    .map(toLine).filter(l => l.text || l.number);
  const heads = lines.map(l => heading(l.text)), known = kind => heads.some(h => h?.kind === kind);
  const hasIngredients = known('ingredients'), hasSteps = known('steps');
  let section = 'top', total = null, prefix = '';

  const setLabel = (key, value) => {
    if (key === 'servings') { const n = Number(/\d+/.exec(value)?.[0]); if (!n || n > 100) return false; out.servings = n; }
    else if (key === 'tags') out.tags = parseTags(value.replace(/#/g, ''));
    else if (key === 'type') {
      out.type = TYPES.find(k => TYPE_WORDS[k]?.test(fold(value))) || null;
      return !!out.type;
    } else if (key === 'source' || key === 'name') { if (out[key]) return false; out[key] = value; }
    else {
      const both = /^\s*(\d+)\s*\+\s*(\d+)/.exec(value);
      if (key === 'total' && both) { out.prep = minutes(both[1]); out.cook = minutes(both[2]); return true; }
      const n = parseMinutes(value) || (/^\s*\d+\s*$/.test(value) ? minutes(value) : null);
      if (!n) return false;
      if (key === 'total') total = n; else out[key] = n;
    }
    return true;
  };
  const addIngredient = text => {
    const last = out.ingredients.length - 1;
    // Some webs put the amount and the ingredient on two lines
    if (last >= 0 && ONLY_AMOUNT.test(out.ingredients[last])) out.ingredients[last] += ` ${text}`;
    else out.ingredients.push(isSubtitle(text) ? text.replace(/:?$/, ':') : text);
  };
  const addStep = l => {
    if (!l.text || /^\d{1,2}$/.test(l.text)) return;
    if (isSubtitle(l.text) && l.text.length < 60) { prefix = `${l.text.replace(/:$/, '')}: `; return; }
    const last = out.steps.length - 1;
    // A line cut in the middle of a sentence belongs to the previous one
    if (!prefix && last >= 0 && !l.bullet && !l.number && /^\p{Ll}/u.test(l.text) && !/[.!?:;]$/.test(out.steps[last])) out.steps[last] += ` ${l.text}`;
    else out.steps.push(prefix + l.text);
    prefix = '';
  };

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], h = heads[i];
    if (h) {
      const next = lines[i + 1];
      if (h.kind === 'steps' && !h.rest && section === 'top' && next && isDuration(next.text)) { out.prep = parseMinutes(next.text); i++; continue; }
      section = h.kind;
      out.servings ??= peopleIn(h.who || '');
      if (h.rest) {
        if (section === 'ingredients') splitCommas(h.rest).forEach(addIngredient);
        else if (section === 'steps') addStep({ text: h.rest });
        else out.notes.push(h.rest);
      }
      continue;
    }
    if (/^https?:\/\/\S+$/.test(l.text) && !out.source) { out.source = l.text; continue; }

    const tag = label(l.text), next = lines[i + 1]?.text || '';
    if (tag && (section === 'top' || tag.value && ['prep', 'cook', 'total', 'source', 'tags'].includes(tag.key))) {
      if (tag.value ? setLabel(tag.key, tag.value) : /\d/.test(next) && !heads[i + 1] && setLabel(tag.key, next)) {
        if (!tag.value) i++;
        continue;
      }
    }
    if (section === 'notes') { out.notes.push(l.text); continue; }
    if (section === 'steps') { addStep(l); continue; }
    if (section === 'ingredients') {
      if (!hasSteps && looksStep(l)) { section = 'steps'; addStep(l); } else if (l.text) addIngredient(l.text);
      continue;
    }

    // Before any heading
    if (!l.text) continue;
    if (l.text.length < 45 && isDuration(l.text)) { total = parseMinutes(l.text); continue; }
    const people = l.text.length < 45 && peopleIn(l.text);
    if (people && (out.name || !/\p{L}{3}.*\(/u.test(l.text))) { out.servings = people; continue; }
    if (!out.name && !l.bullet && !l.number && l.text.length <= 90 && !HAS_NUMBER.test(l.text)) { out.name = l.text; out.emoji ||= l.emoji; continue; }
    if (hasIngredients) { out.notes.push(l.text); continue; }
    if (!hasSteps && looksStep(l) && (out.ingredients.length || l.number)) { section = 'steps'; addStep(l); }
    else if (!looksStep(l) && (looksIngredient(l) || isSubtitle(l.text) || out.ingredients.length || (l.text.length < 90 && !DETAIL.test(fold(l.text))))) addIngredient(l.text);
    else out.notes.push(l.text);
  }
  if (prefix) out.steps.push(prefix.trim());

  const who = /\s*\((?:per a |para )?(\d+)[^()]*\)$/i.exec(out.name);
  if (who && peopleIn(who[0])) { out.servings ??= peopleIn(who[0]); out.name = out.name.slice(0, who.index); }
  out.name = out.name.replace(/[:.]$/, '');
  if (/\p{Lu}{3}/u.test(out.name) && out.name === out.name.toUpperCase()) out.name = capital(out.name.toLowerCase());
  if (out.ingredients.length === 1 && splitCommas(out.ingredients[0]).length > 2) out.ingredients = splitCommas(out.ingredients[0]);
  if (out.steps.length === 1 && splitSentences(out.steps[0]).length > 2) out.steps = splitSentences(out.steps[0]);
  if (total && !out.cook) out.cook = minutes(total - (out.prep || 0));
  return { ...out, notes: out.notes.join('\n') };
}

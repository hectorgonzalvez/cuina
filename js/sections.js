// Section of the shop where each ingredient is found. The first known word decides:
// "brou de pollastre" is a broth, "pit de pollastre" is meat, "suc de llimó" is fruit.

import { fold, wordsOf } from './words.js';

export const SECTIONS = ['verdura', 'carn', 'lactics', 'forn', 'rebost', 'begudes', 'altres'];
const WORDS = {
  verdura: `tomata ceba cebeta all llimó pebrera albergínia tomello romer carlota carabassa carabassí carabassó carbassó creïlla patata moniato porro
    espinacs bleda enciam lletuga cogombre julivert coriandre menta alfàbega anet api fenoll bròquil bròcoli col coliflor carxofa espàrrec bolet
    xampinyó poma pera plàtan taronja mandarina maduixa fraula nabiu gerd mango alvocat pinya raïm meló albercoc pruna préssec bresquilla figa magrana
    gingebre remolatxa rave nap xirivia pèsol fava bajoqueta rúcula ruca canonges sàlvia estragó fonoll celiandre ceballot encisam alfàbrega alfals xili amanida card penca microverdura escarola endívia kale cibulet escalunya vitet bitxo jalapeño
    cebolla ajo puerro pepino perejil manzana naranja lechuga cilantro albahaca aguacate`,
  carn: `pollastre pit cuixa contracuixa vedella porc xai corder conill titot pernil cansalada bacó xoriço llonganissa botifarra salsitxa carn costella llom filet
    ànec sobrassada paté peix salmó bacallà lluç tonyina anxova gamba musclo calamar sèpia polp cloïssa rap sardina llagostí sípia bonítol beicon xistorra rellom sagí
    pollo cerdo ternera carne pescado atún`,
  lactics: `llet iogurt formatge mantega nata crema quallada mató ricotta mascarpone feta parmesà mozzarella gruyère emmental roquefort halloumi quefir pecorino ou clara rovell
    leche queso mantequilla huevo yogur`,
  forn: 'pa panet baguet hamburguesa pan',
  rebost: `oli sal sucre farina arròs pasta espagueti macarró lasanya lassanya fideu cuscús quinoa bulgur cigró llentilla fesol mongeta vinagre pebre comí canyella canella nou
    orenga llorer cúrcuma curri curry clau safrà cardamom espècia herba brou salsa mostassa maionesa quètxup ketchup mel xocolate xocolata cacau llevat maizena fècula midó
    bicarbonat vainilla ametla avellana pinyó anacard pistatxo cacauet fruit pansa dàtil sèsam tahina tahini llavor gelatina codony melmelada oliva oliveta
    tàpera coco soja tofu zumaque sumac galeta civada polenta sèmola dacsa cogombret harissa melassa llegum llentia alcaparra panko caiena cayena garam zaatar za anís nyora torró bescuit torrada duqqa
    aceite azúcar harina arroz vinagre pimienta garbanzo lenteja caldo comino miel`,
  begudes: 'vi cava cervesa aigua rom brandi conyac licor cafè brandy mistela vermut refresc vino agua cerveza'
};
const sections = new Map(Object.entries(WORDS).flatMap(([section, words]) => wordsOf(words).map(w => [w, section])));

const TINNED = /^(?:llauna|llanda|lata|pot|bote)\b|\ben (?:conserva|oli|vinagre|salmorra|escabetx)\b|\bal natural\b/;
const DRY = /\ben (?:pols|polvo)\b|\b(?:sec|seca|secs|seques|deshidrata\w+)\b|\bmolt?a?$|\b(?:triturad[ao]|triturats?|fregit|fregida|concentrat|ratllat)$/;
const FRESH_BEANS = /^(?:monget(?:a|es) (?:tendr|verd)|fesols? (?:tendr|verd))/;
const PLANT_MILK = /^(?:llet|leche|crema) d(?:e |['’])(?:coco|soja|ametl|almendr|civada|avena|arros)/;
// "pimentó" by the spoonful, or smoked, is the spice
const SPICE = /\bpimento\b/, SPOON = /^(?:culler|cuchar|pessi|polsi)/, JAR = /^(?:pot|llauna|lata|bote)$/;

// `measure` is the one from readItem: what comes in a jar or a tin is not in the fresh section
export function sectionOf(name, measure = '') {
  // "per a" is not a pear, and "polpa" is not an octopus
  const text = fold(name).replace(/\b(?:per|polpa)\b/g, ' ');
  if (FRESH_BEANS.test(text)) return 'verdura';
  if (PLANT_MILK.test(text) || (SPICE.test(text) && (SPOON.test(measure) || /fumat|picant/.test(text)))) return 'rebost';
  const found = wordsOf(text).map(w => sections.get(w)).find(Boolean) || 'altres';
  const tinned = TINNED.test(text) || JAR.test(measure);
  if ((found === 'verdura' && (tinned || DRY.test(text))) || (found === 'carn' && tinned)) return 'rebost';
  return found === 'forn' && /ratllat|rallado/.test(text) ? 'rebost' : found;
}

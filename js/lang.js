// Every text shown in the interface

const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;

export const LANG = {
  app: 'La Meua Cuina',
  types: { primeres: 'Primers', segones: 'Segons', postres: 'Postres', beures: 'Begudes', altres: 'Altres' },
  typeOne: { primeres: 'Primer', segones: 'Segon', postres: 'Postres', beures: 'Beguda', altres: 'Altres' },
  photoKinds: { plat: 'Plat', ingredients: 'Ingredients', pagina: 'Pàgina de llibre' },
  back: 'Arrere',
  close: 'Tanca',
  undo: 'Desfés',
  saveFailed: "No s'ha pogut guardar. Comprova que el dispositiu té espai lliure.",
  startFailed: "No s'han pogut obrir les receptes en este navegador. Si uses una finestra privada, prova amb una de normal.",
  notFound: 'Esta recepta ja no existix.',

  list: {
    count: c => n(c, 'recepta', 'receptes'),
    search: 'Busca per nom, ingredient o etiqueta',
    allTags: 'Etiquetes',
    tag: 'Etiqueta',
    sort: 'Ordre',
    az: 'A·Z',
    recent: 'Recents',
    favorites: 'Preferides',
    add: 'Nova recepta',
    addShort: 'Afig',
    data: 'Dades',
    none: 'Cap recepta coincidix amb la busca.',
    clear: 'Lleva els filtres',
    emptyTitle: 'Encara no hi ha receptes',
    emptyText: 'Importa el fitxer de receptes que ja tens o escriu-ne una de nova.',
    import: 'Importa receptes',
    noBackup: 'Encara no has fet cap còpia de seguretat',
    pending: c => `${n(c, 'canvi', 'canvis')} des de l'última còpia`,
    syncFailed: "No s'ha pogut sincronitzar"
  },

  recipe: {
    ingredients: 'Ingredients',
    steps: 'Passos',
    people: c => n(c, 'persona', 'persones'),
    times: x => `× ${String(x).replace('.', ',')}`,
    less: 'Menys quantitat',
    more: 'Més quantitat',
    noServings: 'Esta recepta no indica les racions. Pots multiplicar les quantitats o editar-la per a afegir-les.',
    scaled: 'Els passos conserven les quantitats originals.',
    check: 'Revisa les quantitats assenyalades amb *: tenen xifres que no s\'han recalculat.',
    start: 'Comença a cuinar',
    prep: t => `${t} de preparació`,
    cook: t => `${t} de cocció`,
    notes: 'Notes',
    source: 'Font',
    rating: 'Valoració',
    stars: c => n(c, 'estrela', 'estreles'),
    favorite: 'Preferida',
    edit: 'Edita',
    duplicate: 'Duplica',
    remove: 'Esborra',
    removed: name => `S'ha esborrat «${name}».`,
    photo: 'Obri la foto',
    copyName: name => `${name} (còpia)`
  },

  cook: {
    step: (i, total) => `Pas ${i} de ${total}`,
    next: 'Pas següent',
    finish: 'Acaba',
    exit: 'Ix',
    ingredients: 'Ingredients',
    count: t => `Compta ${t}`
  },

  timer: {
    done: 'Temps!',
    stop: 'Para el temporitzador',
    label: (name, i) => `Pas ${i} · ${name}`
  },

  form: {
    add: 'Nova recepta',
    edit: 'Edita la recepta',
    name: 'Nom',
    type: 'Tipus de plat',
    prep: 'Preparació (min)',
    cook: 'Cocció (min)',
    servings: 'Racions',
    ingredients: 'Ingredients',
    ingredientsHint: 'Un en cada línia',
    ingredientsExample: '400 g de cigrons\n2 grans d\'all\nsal',
    steps: 'Passos',
    stepsHint: 'Si apegues un text de diverses línies, cada línia serà un pas.',
    step: i => `Pas ${i}`,
    addStep: 'Afig un pas',
    removeStep: i => `Lleva el pas ${i}`,
    up: i => `Puja el pas ${i}`,
    photos: 'Fotos',
    photosHint: 'Cada foto es reduïx a menys de 100 KB. La primera de tipus «Plat» és la portada.',
    camera: 'Càmera',
    file: 'Fitxer',
    kind: 'Tipus de foto',
    removePhoto: 'Lleva la foto',
    working: 'Preparant la foto…',
    badPhoto: name => `No s'ha pogut obrir «${name}». Prova amb una imatge JPG, PNG o WebP.`,
    tags: 'Etiquetes',
    tagsHint: 'Separades per comes. «ràpid» s\'afig a soles si la recepta dura 45 minuts o menys.',
    emoji: 'Emoji',
    notes: 'Notes',
    source: 'Font',
    sourceHint: 'Llibre, web o persona',
    save: 'Guarda la recepta',
    cancel: 'Cancel·la',
    needName: 'Escriu el nom de la recepta.',
    saved: 'Recepta guardada.',
    discard: 'Tens canvis sense guardar. Vols eixir i perdre\'ls?'
  },

  sync: {
    title: 'Sincronització',
    intro: 'Tingues les mateixes receptes i fotos al mòbil i a l\'ordinador. Es guarden també en el teu repositori privat de GitHub.',
    how: [
      ['Crea una clau en GitHub', '. L\'enllaç ja deixa emplenats el nom i els permisos.'],
      ['', 'En «Repository access», tria «Only select repositories» i marca «cuina-dades».'],
      ['', 'Prem «Generate token», copia la clau i apega-la ací.']
    ],
    keyName: phone => `La Meua Cuina (${phone ? 'mòbil' : 'ordinador'})`,
    key: 'Clau',
    connect: 'Connecta',
    badKey: 'Esta clau no és correcta. Ha de començar per «github_pat_».',
    now: 'Sincronitza ara',
    disconnect: 'Desconnecta este dispositiu',
    disconnected: 'Dispositiu desconnectat. Les receptes i les fotos continuen ací.',
    working: 'Sincronitzant…',
    down: (i, total) => `Baixant fotos: ${i} de ${total}`,
    up: (i, total) => `Pujant fotos: ${i} de ${total}`,
    done: d => `Tot sincronitzat. Última vegada: ${d}.`,
    errors: {
      offline: 'Ara no hi ha connexió. Se sincronitzarà quan torne.',
      key: 'GitHub no accepta la clau: potser ha caducat o l\'has anul·lada. Desconnecta este dispositiu i posa\'n una de nova.',
      access: 'La clau no té permís. Comprova que has triat el repositori «cuina-dades» i el permís «Contents» de lectura i escriptura.',
      busy: 'GitHub no pot atendre més peticions ara. Es tornarà a provar en uns minuts.',
      storage: 'No s\'han pogut guardar o llegir totes les dades en este dispositiu. Comprova que té espai lliure.',
      other: 'No s\'ha pogut sincronitzar. Les receptes d\'este dispositiu no han canviat.'
    }
  },

  backup: {
    title: 'Les teues dades',
    intro: 'Les receptes i les fotos es guarden en este dispositiu.',
    last: d => `Última còpia: ${d}.`,
    never: 'Encara no has fet cap còpia.',
    exportTitle: 'Guarda una còpia',
    exportText: 'Un fitxer ZIP amb totes les receptes i les fotos. Guarda\'l en un altre lloc, com ara Drive o l\'ordinador.',
    export: 'Descarrega la còpia',
    exported: 'Còpia creada. Comprova que el fitxer està en les descàrregues.',
    missing: c => `Còpia creada, però ${n(c, 'foto no s\'ha trobat', 'fotos no s\'han trobat')}.`,
    exportFailed: "No s'ha pogut crear la còpia.",
    importTitle: 'Importa receptes',
    importText: 'Una còpia ZIP o el fitxer JSON de l\'app antiga. Si una recepta està en els dos llocs, es queda la versió editada més recentment.',
    import: 'Tria el fitxer',
    working: 'Un moment…',
    importFailed: 'No s\'ha pogut llegir el fitxer. Tria una còpia ZIP o el JSON de l\'app antiga. No s\'ha canviat cap recepta.',
    result: m => [
      m.added && n(m.added, 'recepta nova', 'receptes noves'),
      m.updated && n(m.updated, 'actualitzada', 'actualitzades'),
      m.deleted && n(m.deleted, 'esborrada', 'esborrades'),
      m.same && n(m.same, 'sense canvis', 'sense canvis')
    ].filter(Boolean).join(', ') || 'Cap canvi',
    invalid: c => `${n(c, 'recepta no era vàlida i no s\'ha importat', 'receptes no eren vàlides i no s\'han importat')}.`,
    buried: c => `${n(c, 'recepta de la còpia està esborrada', 'receptes de la còpia estan esborrades')} en este dispositiu.`,
    restore: 'Recupera-les'
  }
};

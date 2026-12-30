/**
 * Wortliste des Filters (#96, App-Store-Richtlinie 1.2), selbst zusammengestellt.
 * Erweitern: docs/runbooks/go-live.md, „Wortliste erweitern“.
 *
 * Schreibweise: klein, mit Umlauten und Sonderzeichen wie üblich. Groß/Klein,
 * Akzente, „ae“ für „ä“, 0/1/3/@, wiederholte Buchstaben und Trennzeichen
 * erledigt der Filter (wortfilter.ts), solche Varianten gehören nicht hierher.
 *
 * WOERTER trifft nur das ganze Wort. Beugungen deshalb einzeln eintragen.
 * Nicht eintragen, was in einer der drei Sprachen harmlos ist, auch nicht nach
 * dem Wegfall der Akzente: „Möse“ (Mose), „piç“ (pic), „göt“ (got),
 * „sik“ (sık), „dick“, „Ass“.
 */
export const WOERTER: readonly string[] = [
  // --- Deutsch: Beleidigungen
  'arsch',
  'ärsche',
  'arschgeige',
  'arschgesicht',
  'vollidiot',
  'vollidioten',
  'vollpfosten',
  'spast',
  'spasten',
  'spasti',
  'spastis',
  'behindi',
  'scheißkerl',
  'scheißfotze',
  'dreckskerl',
  'schlampe',
  'schlampen',
  'hure',
  'huren',
  'nutte',
  'nutten',
  // --- Deutsch: sexualisiert
  'fick',
  'ficken',
  'fickt',
  'ficke',
  'fick dich',
  'verfickt',
  'verfickte',
  'verfickter',
  'gefickt',
  'wichsen',
  'titten',
  'anal',
  'porno',
  'pornos',
  // --- Deutsch: rassistisch und volksverhetzend
  'neger',
  'negerin',
  'negerlein',
  'kanake',
  'kanaken',
  'kümmeltürke',
  'kümmeltürken',
  'schlitzauge',
  'schlitzaugen',
  'zigeunerpack',
  'judensau',
  'judenschwein',
  'untermensch',
  'untermenschen',
  'nazischwein',
  'heil hitler',
  'sieg heil',
  'ausländer raus',

  // --- Englisch: Beleidigungen
  'asshole',
  'assholes',
  'bitch',
  'bitches',
  'bastard',
  'bastards',
  'dickhead',
  'dickheads',
  'cunt',
  'cunts',
  'whore',
  'whores',
  'slut',
  'sluts',
  'wanker',
  'wankers',
  'retarded',
  'kys',
  'kill yourself',
  // --- Englisch: sexualisiert
  'fck',
  'fuk',
  'cock',
  'cocks',
  'pussy',
  'porn',
  'wank',
  'blowjob',
  'cumshot',
  // --- Englisch: rassistisch und volksverhetzend
  'nigger',
  'niggers',
  'nigga',
  'niggas',
  'faggot',
  'faggots',
  'chink',
  'chinks',
  'kike',
  'kikes',
  'paki',
  'pakis',
  'white power',

  // --- Türkisch: Beleidigungen
  'amk',
  'ibne',
  'ibneler',
  'kahpe',
  'pezevenk',
  'gavat',
  'yavşak',
  'gerizekalı',
  'götveren',
  'piç kurusu',
  'sürtük',
  // --- Türkisch: sexualisiert
  'siktir',
  'siktir git',
  'sikeyim',
  'sikerim',
  'amcık',
  'yarrak',
  'amına koyayım',
  'amına koyim',
];

/**
 * STAEMME treffen auch mitten im Wort („duarschloch“). Nur eintragen, was in
 * keinem harmlosen Wort vorkommt: „siktir“ steckt in „eksiktir“, „nigger“ in
 * „snigger“, beide stehen deshalb oben.
 */
export const STAEMME: readonly string[] = [
  'arschloch',
  'arschlöch',
  'hurensohn',
  'hurensöhn',
  'fotze',
  'wichser',
  'missgeburt',
  'drecksau',
  'schwuchtel',
  'fuck',
  'orospu',
];

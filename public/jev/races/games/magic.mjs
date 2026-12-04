// Magic 20 Questions. The secret is a Magic: The Gathering card from about 300 well-known
// cards (the top by EDHREC rank, from Scryfall: data/magic/build.mjs -> data/magic/cards.json).
// Ask yes/no questions; code answers each one straight from the card's fields (colors, types,
// mana value, keywords, legality, first printing…), with no model and no hand-filled table.
//
// The difference from 20 Questions (games/twenty.mjs): racers don't see the pool. A person
// playing this doesn't get a list of 300 cards to cross off; they get the answers so far, how
// many cards still fit, and what they know about Magic. So the state has a count, not a list.
// Once 8 or fewer cards fit, the state shows that shortlist and guessing becomes a legal move.
//
// Who decides what:
//   code   answers from the card data, and counts the cards that still fit (`cards_that_fit`)
//   code   guesses when exactly one card fits (or, out of questions, the first that fits)
//   racer  (one Choice) Which question splits the cards that could still fit most evenly?
//          With a shortlist on the table, the same Choice also has a guess per card.
// When code decides alone, turn() returns `forced`: the move, with no model call.
//
// Type a card: any card name, looked up on Scryfall on the server (`/cards/named?fuzzy=`),
// then added to the pool. The card's fields live in the game state (`s.custom`), so any turn
// can be rebuilt from `s` alone.
//
// Pure module: no Node or browser APIs (fetch is passed in), so the server, the CLI, the
// Pages function and the browser's You lane all run it.

export const MAX_TURNS = 20;
export const MISS_TURNS = MAX_TURNS + 5;
export const GUESS = 'Guess: ';
export const SHORTLIST = 8; // this many cards or fewer: show them, and guesses are legal

// ---------- the cards, from Scryfall ----------

// Scryfall asks for a User-Agent and an Accept header, and 50–100 ms between requests (500 ms
// for searches and name lookups).
export const SCRYFALL = 'https://api.scryfall.com';
export const SCRYFALL_HEADERS = { 'User-Agent': 'jev-races/1.0', Accept: 'application/json' };
const scryfallWait = url => /\/cards\/(search|named)/.test(url) ? 500 : 100;
const sleep = ms => new Promise(r => setTimeout(r, ms));
// getJson(url) for the functions below, from the caller's fetch: waits before each request,
// tries again after a 429, and throws an error with .status otherwise (404: nothing found).
export const scryfallGetter = fetchFn => async url => {
  for (let attempt = 0; ; attempt++) {
    await sleep(scryfallWait(url));
    const r = await fetchFn(url, { headers: SCRYFALL_HEADERS });
    if (r.status === 429 && attempt < 3) { await sleep(2000 * 2 ** attempt); continue; }
    if (!r.ok) throw Object.assign(new Error(`Scryfall HTTP ${r.status}`), { status: r.status });
    return r.json();
  }
};
export const FORMATS = ['modern', 'pioneer', 'pauper'];
const SUPERTYPES = new Set(['Legendary', 'Basic', 'Snow', 'World', 'Ongoing']);

// Its own keywords: the ones on a keyword line ("Flying, vigilance", "Ward {2}"), not ones it
// gives to other cards ("Creatures you control have flying").
function ownKeywords(c) {
  const kws = c.keywords ?? [];
  const own = new Set();
  for (const line of String(c.oracle_text ?? '').split('\n')) {
    const parts = line.replace(/ \(.*\)$/, '').split(/[,;] /);
    const hits = parts.map(p => kws.find(k => p.toLowerCase().startsWith(k.toLowerCase())));
    if (hits.every(Boolean)) hits.forEach(k => own.add(k));
  }
  return kws.filter(k => own.has(k));
}

// One card as the game keeps it, from its usual printing (image, artist) and its first
// printing (year, rarity, kind of product). Only the fields the questions need.
const WUBRG = ['W', 'U', 'B', 'R', 'G'];
export function cardFrom(card, first = card) {
  const [left, right = ''] = card.type_line.split(' — ');
  const words = left.split(' ');
  return {
    name: card.name,
    mv: card.cmc ?? 0,
    colors: WUBRG.filter(x => card.colors?.includes(x)).join(''),
    identity: WUBRG.filter(x => card.color_identity?.includes(x)).join(''),
    supertypes: words.filter(w => SUPERTYPES.has(w)),
    types: words.filter(w => !SUPERTYPES.has(w)),
    subtypes: right ? right.split(' ') : [],
    keywords: ownKeywords(card),
    power: card.power ?? null,
    makes_mana: !!card.produced_mana?.length,
    game_changer: !!card.game_changer,
    legal: Object.fromEntries(FORMATS.map(f => [f, card.legalities?.[f] ?? 'not_legal'])),
    first_year: +first.released_at.slice(0, 4),
    first_rarity: first.rarity,
    first_set_type: first.set_type,
    image: card.image_uris.normal,
    artist: card.artist ?? '',
  };
}

// A card we can play: one face, one printing with an image, real paper Magic.
export const playable = c => c && !c.card_faces && c.image_uris?.normal && c.games?.includes('paper') &&
  c.set_type !== 'funny' && !/Token|Basic|Emblem/.test(c.type_line ?? '') && c.layout !== 'token';

// The first printing: the oldest paper one that isn't a promo (else the oldest paper one).
export const FIRST = 'game:paper -st:memorabilia -is:promo';
const searchUrl = q => `${SCRYFALL}/cards/search?order=released&dir=asc&unique=prints&q=${encodeURIComponent(q)}`;
export async function firstPrinting(getJson, card) {
  for (const q of [`oracleid:${card.oracle_id} ${FIRST}`, `oracleid:${card.oracle_id} game:paper`]) {
    try { return (await getJson(searchUrl(q))).data[0]; } catch (e) { if (e.status !== 404) throw e; }
  }
  return card;
}

// Type a card: Scryfall's fuzzy name search, then its first printing. getJson: scryfallGetter(fetch).
export async function lookupCard(getJson, name) {
  let c;
  try { c = await getJson(`${SCRYFALL}/cards/named?fuzzy=${encodeURIComponent(name)}`); } catch (e) {
    if (e.status === 404) throw new Error(`No card called “${name}” on Scryfall`);
    throw e;
  }
  if (!playable(c)) throw new Error(`${c.name} isn't in this game (two faces, a token, or not a paper card)`);
  return cardFrom(c, await firstPrinting(getJson, c));
}

// A card that came back from a browser (s.custom): only these fields, only sane values.
const word = x => typeof x === 'string' && /^[\p{L}\p{N}'’ -]{1,30}$/u.test(x);
const words = x => Array.isArray(x) && x.length <= 12 && x.every(word);
export function checkCard(c) {
  const ok = c && typeof c === 'object' &&
    typeof c.name === 'string' && cleanName(c.name) === c.name &&
    Number.isFinite(c.mv) && c.mv >= 0 && c.mv <= 20 &&
    /^W?U?B?R?G?$/.test(c.colors) && /^W?U?B?R?G?$/.test(c.identity) &&
    words(c.supertypes) && words(c.types) && words(c.subtypes) && words(c.keywords) &&
    (c.power === null || (typeof c.power === 'string' && c.power.length <= 5)) &&
    typeof c.makes_mana === 'boolean' && typeof c.game_changer === 'boolean' &&
    c.legal && FORMATS.every(f => ['legal', 'not_legal', 'banned', 'restricted'].includes(c.legal[f])) &&
    Number.isInteger(c.first_year) && c.first_year >= 1993 && c.first_year <= 2100 &&
    ['common', 'uncommon', 'rare', 'mythic', 'special', 'bonus'].includes(c.first_rarity) && word(c.first_set_type) &&
    typeof c.image === 'string' && c.image.startsWith('https://cards.scryfall.io/') && c.image.length < 200 &&
    typeof c.artist === 'string' && c.artist.length <= 80;
  if (!ok) throw new Error('Bad card');
  const keep = ['name', 'mv', 'colors', 'identity', 'supertypes', 'types', 'subtypes', 'keywords', 'power', 'makes_mana', 'game_changer',
    'first_year', 'first_rarity', 'first_set_type', 'image', 'artist'];
  return { ...Object.fromEntries(keep.map(k => [k, c[k]])), legal: Object.fromEntries(FORMATS.map(f => [f, c.legal[f]])) };
}

// A typed card name: trimmed, at most 80 characters, letters/digits/spaces and a little punctuation.
export function cleanName(x) {
  if (typeof x !== 'string') return null;
  const t = x.trim().replace(/\s+/g, ' ');
  return t.length && t.length <= 80 && /^[\p{L}\p{N}][\p{L}\p{N} ',’.:!?&/+-]*$/u.test(t) ? t : null;
}

// ---------- the questions ----------

// Each question has an exact answer from the card's fields. No "is it good?", no rules text.
const has = (list, x) => list.includes(x);
const identity = x => c => c.identity.includes(x);
const type = x => c => has(c.types, x);
const sub = x => c => has(c.subtypes, x);
const kw = x => c => has(c.keywords, x);
const legal = f => c => c.legal[f] === 'legal';
const firstLetter = c => c.name.normalize('NFD').replace(/[^A-Za-z]/g, '')[0]?.toUpperCase() ?? '';

export const QUESTIONS = {
  // Colors. The five colors go by color identity (Commander's rule: a Signet that makes
  // white and blue mana is white and blue), so the mana rocks can be told apart.
  'Is white in its color identity?': identity('W'),
  'Is blue in its color identity?': identity('U'),
  'Is black in its color identity?': identity('B'),
  'Is red in its color identity?': identity('R'),
  'Is green in its color identity?': identity('G'),
  'Is it multicolored?': c => c.colors.length >= 2,
  'Is it colorless?': c => c.colors.length === 0,
  // Card types
  'Is it a creature?': type('Creature'),
  'Is it an artifact?': type('Artifact'),
  'Is it an enchantment?': type('Enchantment'),
  'Is it an instant or sorcery?': c => has(c.types, 'Instant') || has(c.types, 'Sorcery'),
  'Is it an instant?': type('Instant'),
  'Is it legendary?': c => has(c.supertypes, 'Legendary'),
  'Is it a legendary creature?': c => has(c.supertypes, 'Legendary') && has(c.types, 'Creature'),
  // Subtypes
  'Is it a Human?': sub('Human'),
  'Is it an Elf?': sub('Elf'),
  'Is it an Equipment?': sub('Equipment'),
  // Mana value
  'Does it cost 1 or less?': c => c.mv <= 1,
  'Does it cost 2 or less?': c => c.mv <= 2,
  'Does it cost 3 or less?': c => c.mv <= 3,
  'Does it cost 5 or more?': c => c.mv >= 5,
  'Is it a creature with power 4 or more?': c => has(c.types, 'Creature') && /^\d+$/.test(c.power ?? '') && +c.power >= 4,
  // Keywords printed on the card, and what it does with mana
  'Does it have flying?': kw('Flying'),
  'Does it have flash?': kw('Flash'),
  'Can it make mana?': c => c.makes_mana,
  // Rarity and era (its first printing that wasn't a promo)
  'Was it rare or mythic rare when first printed?': c => c.first_rarity === 'rare' || c.first_rarity === 'mythic',
  'Was it common when first printed?': c => c.first_rarity === 'common',
  'Was it first printed before 2000?': c => c.first_year < 2000,
  'Was it first printed before 2010?': c => c.first_year < 2010,
  'Was it first printed before 2015?': c => c.first_year < 2015,
  'Was it first printed before 2020?': c => c.first_year < 2020,
  'Was it first printed in a Commander product?': c => c.first_set_type === 'commander',
  // Formats (as of the day the cards were fetched)
  'Is it legal in Modern?': legal('modern'),
  'Is it legal in Pioneer?': legal('pioneer'),
  'Is it legal in Pauper?': legal('pauper'),
  "Is it on Commander's Game Changers list?": c => c.game_changer,
  // The name
  'Does its name start with a letter from A to M?': c => firstLetter(c) >= 'A' && firstLetter(c) <= 'M',
  'Is its name a single word?': c => !c.name.includes(' '),
  'Does its name have a comma in it?': c => c.name.includes(','),
};
const QS = Object.keys(QUESTIONS);

// ---------- the game ----------

// The pool this game plays: with a typed card added (if it isn't already in it).
export function poolFor(data, s) {
  if (!s.custom || data.byName[s.custom.name]) return data.cards;
  return [...data.cards, checkCard(s.custom)];
}
const findCard = (data, s, name) => poolFor(data, s).find(c => c.name === name);
export const answer = (card, q) => QUESTIONS[q](card) ? 'yes' : 'no';

// The cards that fit every answer so far and haven't been guessed.
export const stillFit = (pool, s) => pool.filter(c => !s.guessed.includes(c.name) && s.answers.every(a => answer(c, a.question) === a.answer));

// Cards with the same answers to every question can never be told apart by questions alone.
export function clashes(cards) {
  const sig = {};
  for (const c of cards) (sig[QS.map(q => answer(c, q)[0]).join('')] ??= []).push(c.name);
  return Object.values(sig).filter(v => v.length > 1);
}

// Everything code knows on a turn.
export function view(data, s) {
  const pool = poolFor(data, s);
  const asked = new Set(s.answers.map(a => a.question));
  const unasked = QS.filter(q => !asked.has(q));
  const fit = stillFit(pool, s).map(c => c.name);
  return {
    poolSize: data.cards.length,
    typed: pool.length > data.cards.length,   // a typed card joined the pool
    answers: s.answers,
    wrongGuesses: s.guessed,
    unasked,
    fit,                                        // the cards that still fit (code only; racers get the count)
    shortlist: fit.length <= SHORTLIST ? fit : null,
    turnsLeft: MAX_TURNS - s.turns,
    secretNumber: s.r + 1,
    secretCount: s.secrets.length,
  };
}

// The state every racer gets: the answers, a count, and the shortlist once it's short.
export function stateFor(game) {
  const pool = `${game.poolSize} well-known cards (the most-played nonland cards on EDHREC, so mostly Commander staples)`;
  return {
    game: (game.typed ? `I am thinking of a Magic: The Gathering card that someone typed in; cards_that_fit counts it along with ${pool}.`
      : `I am thinking of one Magic: The Gathering card, one of ${pool}.`) + ' Find it in as few turns as possible.',
    answers: game.answers.map(a => `${a.question} ${a.answer}`),
    ...(game.wrongGuesses.length ? { wrong_guesses: game.wrongGuesses } : {}),
    cards_that_fit: game.fit.length,
    ...(game.shortlist ? { shortlist: game.shortlist } : {}),
    turns_left: game.turnsLeft,
  };
}

// The one judgment, the same for every racer (Jev, the LLMs, You).
export const askText = 'Which question splits the cards that could still fit most evenly?';
export const shortText = 'Which move finds the card in the fewest turns: a question that splits the shortlist evenly, or a guess?';

// Code's move, when code can decide alone: one card fits, or no questions are left.
export function codeMove(game) {
  if (game.fit.length === 1 || !game.unasked.length) return GUESS + game.fit[0];
  return null;
}

// Case ids: 'a' | 'b' (three fixed secrets), 'random' (three random, settled by resolve()),
// 'one:<card>', 'set:<x>|<y>|<z>', 'type:<any card name>'.
export function parseCase(caseId) {
  const [kind, ...rest] = String(caseId).split(':');
  return { kind, arg: rest.join(':') };
}
const inPool = (data, name) => data.cards.find(c => c.name.toLowerCase() === name.toLowerCase());

// A typed card that isn't in the pool needs a Scryfall lookup before the race: its name and
// the key its recording is filed under. null if it needs none.
export function lookupFor(data, caseId) {
  const { kind, arg } = parseCase(caseId);
  if (kind !== 'type') return null;
  const name = cleanName(arg);
  if (!name) throw new Error('Type a card name (letters and spaces, up to 80 characters)');
  if (inPool(data, name)) return null;
  return { name, key: { lookup: 'scryfall', name: name.toLowerCase() } };
}

export default {
  id: 'magic',
  title: 'Magic 20 Questions',
  blurb: 'A secret Magic: The Gathering card from about 300 well-known ones, or any card you type. Ask yes/no questions; code answers from Scryfall card data. Racers see only how many cards still fit, until 8 or fewer do. Fewest turns wins.',
  steps: 'turns',

  async load(readJson) {
    const d = await readJson('magic/cards.json');
    return { ...d, byName: Object.fromEntries(d.cards.map(c => [c.name, c])) };
  },

  cases: data => [
    ...Object.keys(data.sets).map(k => ({ id: k, label: `Three cards (set ${k.toUpperCase()})` })),
    { id: 'random', label: '3 random cards' },
  ],

  resolve(data, caseId) {
    if (caseId !== 'random') return caseId;
    const pool = data.cards.map(c => c.name);
    return 'set:' + Array.from({ length: 3 }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]).join('|');
  },

  lookupFor,
  lookupCard,

  // extra: { card } for a typed card that isn't in the pool (lookupCard's result).
  init(data, caseId, extra) {
    const { kind, arg } = parseCase(caseId);
    const base = { r: 0, answers: [], guessed: [], turns: 0, results: [] };
    if (kind === 'type') {
      const name = cleanName(arg);
      if (!name) throw new Error('Type a card name (letters and spaces, up to 80 characters)');
      const found = inPool(data, name) ?? (extra?.card && data.byName[extra.card.name]);
      if (found) return { ...base, secrets: [found.name] };
      if (!extra?.card) throw new Error(`No card data yet for “${name}”`);
      const card = checkCard(extra.card);
      return { ...base, secrets: [card.name], custom: card };
    }
    const secrets = kind === 'one' ? [arg] : kind === 'set' ? arg.split('|') : data.sets[kind];
    if (!secrets?.length || secrets.some(x => !data.byName[x])) throw new Error(`Unknown case "${caseId}"`);
    return { ...base, secrets };
  },

  done: s => s.r >= s.secrets.length,

  // A turn: the state, the question and the legal options every racer gets, my Jev request
  // (one Choice) and, when code decides alone, `forced` (play it with no model call).
  turn(data, s) {
    const game = view(data, s);
    const state = stateFor(game);
    const question = game.shortlist ? shortText : askText;
    const names = [...game.unasked, ...(game.shortlist ?? []).map(x => GUESS + x)];
    const options = names.map(name => ({ name }));
    const forced = codeMove(game);
    const jev = {
      state,
      questions: { ask: { type: 'choice', instructions: question, criteria: Object.fromEntries(names.map(q => [q, null])) } },
      decide: a => ({ move: a.ask.choice, probs: a.ask.probabilities, why: `${game.fit.length} fit → ${game.shortlist ? 'ask or guess' : 'ask'}` }),
    };
    return { state, question, options, jev,
      ...(forced ? { forced, why: game.fit.length === 1 ? '1 fits → code guesses' : 'no questions left → code guesses' } : {}) };
  },

  apply(data, s, move) {
    const secret = s.secrets[s.r];
    const card = findCard(data, s, secret);
    const game = view(data, s);
    const turns = s.turns + 1;
    const next = (res, note) => ({ s: { ...s, r: s.r + 1, answers: [], guessed: [], turns: 0, results: [...s.results, res] }, note, round: res });
    let out;
    if (typeof move === 'string' && move.startsWith(GUESS) && (game.shortlist ?? game.fit).includes(move.slice(GUESS.length))) {
      const g = move.slice(GUESS.length);
      if (g === secret) return next({ secret, turns, solved: true }, `${g}? Yes! (${turns} turns)`);
      out = { s: { ...s, turns, guessed: [...s.guessed, g] }, note: `${g}? No.` };
    } else if (typeof move === 'string' && Object.hasOwn(QUESTIONS, move) && game.unasked.includes(move)) {
      const a = answer(card, move);
      out = { s: { ...s, turns, answers: [...s.answers, { question: move, answer: a }] }, note: `${move} ${a}` };
    } else {
      out = { s: { ...s, turns }, note: `not a legal move: ${String(move).slice(0, 60)}` };
    }
    if (turns >= MAX_TURNS) return next({ secret, turns: MISS_TURNS, solved: false }, `Out of turns. It was ${secret}. (counts as ${MISS_TURNS})`);
    return out;
  },

  result(s) {
    const turns = s.results.reduce((a, r) => a + r.turns, 0);
    return { score: -turns, turns, solved: s.results.filter(r => r.solved).length, headline: `${turns} turns`,
      detail: s.results.map(r => `${r.secret}: ${r.solved ? r.turns : 'missed'}`).join(' · ') };
  },
};

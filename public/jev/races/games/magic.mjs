// Magic 20 Questions. The secret is one Magic: The Gathering card, out of every nonland paper
// card with one face (about 25,000, from Scryfall's bulk data: data/magic/build.mjs ->
// data/magic/cards.json). Ask yes/no questions; code answers each one straight from the card's
// fields (colors, types, mana value, keywords, power, first printing, the name…), with no model
// and no hand-filled table.
//
// The difference from 20 Questions (games/twenty.mjs): racers don't see the pool. A person
// playing this doesn't get a list of 25,000 cards to cross off; they get the answers so far,
// how many cards still fit, and what they know about Magic. So the state has a count, not a
// list. Once 8 or fewer cards fit, the state shows that shortlist and guessing becomes legal.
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

// Turns: a player who reads the pool and always splits it most evenly needs 15.4 per card on
// average, 21 at most (build.mjs prints the figures). 30 leaves room for a player who can't
// see the pool and has to judge the splits from what it knows about Magic.
export const MAX_TURNS = 30;
export const MISS_TURNS = MAX_TURNS + 5; // out of turns counts as this many (the same +5 as 20 Questions)
export const GUESS = 'Guess: ';
export const SHORTLIST = 8; // this many cards or fewer: show them, and guesses are legal

// The buttons: one famous card each. Every race is one card, the same for every lane.
export const PICKS = ['Sol Ring', 'Counterspell', 'Lightning Bolt', 'Rhystic Study', 'Cyclonic Rift', 'Llanowar Elves',
  'Skullclamp', 'Craterhoof Behemoth', 'Lightning Greaves', 'Dark Ritual'];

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
export const FORMATS = ['standard', 'pioneer', 'modern', 'pauper'];
const LEGAL = { legal: 'L', not_legal: 'N', banned: 'B', restricted: 'R' };
const SUPERTYPES = ['Legendary', 'Basic', 'Snow', 'World', 'Ongoing', 'Elite', 'Host'];
export const GAME_TYPES = ['Artifact', 'Creature', 'Enchantment', 'Instant', 'Sorcery', 'Planeswalker', 'Battle', 'Kindred', 'Tribal'];
const RARITY = { c: 'common', u: 'uncommon', r: 'rare', m: 'mythic', s: 'special', b: 'bonus' };

// "Legendary Creature — Elf Druid" -> its supertypes, types and subtypes.
export function splitType(line) {
  const [left, right = ''] = String(line).split(' — ');
  const words = left.split(' ').filter(Boolean);
  return { supertypes: words.filter(w => SUPERTYPES.includes(w)), types: words.filter(w => !SUPERTYPES.includes(w)), subtypes: right ? right.split(' ') : [] };
}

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

// The picture, built from the printing's Scryfall id (Scryfall's own URL pattern).
export const imageUrl = id => `https://cards.scryfall.io/normal/front/${id[0]}/${id[1]}/${id}.jpg`;

// One card as the game keeps it, from a printing that has its picture (id, artist) and its
// first printing (year, rarity, kind of product). Only the fields the questions need.
const WUBRG = ['W', 'U', 'B', 'R', 'G'];
export function cardFrom(card, first = card) {
  return {
    name: card.name,
    mv: card.cmc ?? 0,
    colors: WUBRG.filter(x => card.colors?.includes(x)).join(''),
    identity: WUBRG.filter(x => card.color_identity?.includes(x)).join(''),
    type_line: card.type_line,
    ...splitType(card.type_line),
    keywords: ownKeywords(card),
    power: card.power ?? null,
    toughness: card.toughness ?? null,
    makes_mana: !!card.produced_mana?.length,
    game_changer: !!card.game_changer,
    reserved: !!card.reserved,
    doubled: /\{([WUBRG])\}.*\{\1\}/.test(card.mana_cost ?? ''),   // two or more of one colored symbol, like {U}{U}
    legal: Object.fromEntries(FORMATS.map(f => [f, card.legalities?.[f] ?? 'not_legal'])),
    first_year: +first.released_at.slice(0, 4),
    first_rarity: first.rarity,
    from_commander: first.set_type === 'commander',
    rank: card.edhrec_rank ?? null,
    id: card.id,
    artist: card.artist ?? '',
  };
}

// The yes/no fields, one letter each in a row's flags.
const FLAGS = [['M', 'makes_mana'], ['G', 'game_changer'], ['R', 'reserved'], ['D', 'doubled'], ['C', 'from_commander']];
// cards.json keeps each card as one short row (the order of `fields` there); the game expands it.
export function pack(c) {
  return [c.name, c.mv, c.colors, c.identity, c.type_line, c.keywords.join(','), c.power ?? '', c.toughness ?? '',
    FLAGS.filter(([, k]) => c[k]).map(([f]) => f).join(''), FORMATS.map(f => LEGAL[c.legal[f]] ?? 'N').join(''),
    c.first_year, c.first_rarity[0], c.rank ?? 0, c.id, c.artist];
}
const UNLEGAL = Object.fromEntries(Object.entries(LEGAL).map(([k, v]) => [v, k]));
export const FIELDS = ['name', 'mv', 'colors', 'identity', 'type_line', 'keywords', 'power', 'toughness', 'flags', 'legal', 'first_year', 'first_rarity', 'rank', 'id', 'artist'];
export function unpack(r) {
  const [name, mv, colors, identity, type_line, keywords, power, toughness, flags, legal, first_year, rarity, rank, id, artist] = r;
  return { name, mv, colors, identity, type_line, ...splitType(type_line), keywords: keywords ? keywords.split(',') : [],
    power: power === '' ? null : power, toughness: toughness === '' ? null : toughness,
    ...Object.fromEntries(FLAGS.map(([f, k]) => [k, flags.includes(f)])),
    legal: Object.fromEntries(FORMATS.map((f, i) => [f, UNLEGAL[legal[i]]])), first_year, first_rarity: RARITY[rarity],
    rank: rank || null, id, artist };
}

// A typed card we can play: one face, a paper card with a picture, not a land or token.
export const playable = c => c && !c.card_faces && c.image_uris?.normal && c.games?.includes('paper') && !c.digital &&
  c.legalities?.vintage !== 'not_legal' && !/Token|Land|Emblem/.test(c.type_line ?? '') && !/token|art_series|emblem/.test(c.layout ?? '');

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
  if (!playable(c)) throw new Error(`${c.name} isn't in this game (a land, two faces, a token, or not a paper card)`);
  return cardFrom(c, await firstPrinting(getJson, c));
}

// A card that came back from a browser (s.custom): only these fields, only sane values.
const word = x => typeof x === 'string' && /^[\p{L}\p{N}'’ -]{1,30}$/u.test(x);
const words = x => Array.isArray(x) && x.length <= 12 && x.every(word);
const pt = x => x === null || (typeof x === 'string' && x.length <= 5);
export function checkCard(c) {
  const ok = c && typeof c === 'object' &&
    typeof c.name === 'string' && cleanName(c.name) === c.name &&
    Number.isFinite(c.mv) && c.mv >= 0 && c.mv <= 20 &&
    /^W?U?B?R?G?$/.test(c.colors) && /^W?U?B?R?G?$/.test(c.identity) &&
    typeof c.type_line === 'string' && c.type_line.length <= 80 && /^[\p{L} —’'-]+$/u.test(c.type_line) &&
    words(c.keywords) && pt(c.power) && pt(c.toughness) &&
    FLAGS.every(([, k]) => typeof c[k] === 'boolean') &&
    c.legal && FORMATS.every(f => Object.hasOwn(LEGAL, c.legal[f])) &&
    Number.isInteger(c.first_year) && c.first_year >= 1993 && c.first_year <= 2100 &&
    Object.values(RARITY).includes(c.first_rarity) &&
    (c.rank === null || (Number.isInteger(c.rank) && c.rank > 0)) &&
    typeof c.id === 'string' && /^[0-9a-f-]{36}$/.test(c.id) &&
    typeof c.artist === 'string' && c.artist.length <= 80;
  if (!ok) throw new Error('Bad card');
  const keep = ['name', 'mv', 'colors', 'identity', 'type_line', 'keywords', 'power', 'toughness', ...FLAGS.map(([, k]) => k),
    'first_year', 'first_rarity', 'rank', 'id', 'artist'];
  return { ...Object.fromEntries(keep.map(k => [k, c[k]])), ...splitType(c.type_line), legal: Object.fromEntries(FORMATS.map(f => [f, c.legal[f]])) };
}

// A typed card name: trimmed, at most 80 characters, letters/digits/spaces and a little punctuation.
export function cleanName(x) {
  if (typeof x !== 'string') return null;
  const t = x.trim().replace(/\s+/g, ' ');
  return t.length && t.length <= 80 && /^[\p{L}\p{N}][\p{L}\p{N} ',’.:!?&/+-]*$/u.test(t) ? t : null;
}

// ---------- the questions ----------

// Each question has an exact answer from the card's fields. No "is it good?", no rules text
// beyond its keywords, and nothing that depends on which cards are left (no "is its name
// before <the middle of what's left>?"): a racer has to know Magic to pick a good one.
// BANK rows: [question, test, what a "no" adds to the lane card's "not:" notes ('': nothing the card doesn't already show)].
const has = (list, x) => list.includes(x);
const type = x => c => has(c.types, x);
const sub = x => c => has(c.subtypes, x);
const kw = x => c => has(c.keywords, x);
const legal = f => c => c.legal[f] === 'legal';
export const num = x => /^\d+$/.test(x ?? '') ? +x : null;   // power/toughness; null for *, X, 1+* and the like
const creatureWith = (k, test) => c => has(c.types, 'Creature') && num(c[k]) !== null && test(num(c[k]));
export const firstLetter = c => c.name.normalize('NFD').replace(/[^A-Za-z]/g, '')[0]?.toUpperCase() ?? '';
const letters = (a, z) => c => firstLetter(c) >= a && firstLetter(c) <= z;
const nameWords = c => c.name.split(' ').length;
const anyOf = (list, xs) => xs.some(x => list.includes(x));
const COLOR = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
const colorList = xs => xs.map(x => COLOR[x]).join(', ').replace(/, ([a-z]+)$/, ' or $1');
const inIdentity = xs => c => xs.some(x => c.identity.includes(x));
const EVERGREEN = ['Flying', 'First strike', 'Double strike', 'Deathtouch', 'Haste', 'Hexproof', 'Indestructible', 'Lifelink', 'Menace', 'Reach', 'Trample', 'Vigilance'];

// Broad questions that cut the whole pool roughly in half come first in each group, then
// narrower ones that cut what's usually left after a few answers (one color, a creature type,
// a keyword), then the name, which tells apart cards that agree on everything else.
export const BANK = [
  // Colors, always by color identity (Commander's rule: every mana symbol on the card counts,
  // so a Signet that makes white and blue mana is white and blue).
  ['Is red or green in its color identity, or is it colorless?', c => !c.identity || inIdentity(['R', 'G'])(c), ''],
  ['Is white, blue or black in its color identity?', inIdentity(['W', 'U', 'B']), ''],
  ['Is it mono-colored (exactly one color in its color identity)?', c => c.identity.length === 1, ''],
  ['Is it colorless (no colors in its color identity)?', c => !c.identity, ''],
  ...[['W', 'U'], ['U', 'B'], ['B', 'R'], ['R', 'G'], ['G', 'W']].map(xs => [`Is ${colorList(xs)} in its color identity?`, inIdentity(xs), '']),
  ...Object.entries(COLOR).map(([x, name]) => [`Is ${name} in its color identity?`, inIdentity([x]), '']),
  // Card types
  ['Is it a creature?', type('Creature'), ''],
  ['Is it an artifact or an enchantment?', c => anyOf(c.types, ['Artifact', 'Enchantment']), ''],
  ['Is it an instant or sorcery?', c => anyOf(c.types, ['Instant', 'Sorcery']), ''],
  ['Is it an artifact?', type('Artifact'), ''],
  ['Is it an instant?', type('Instant'), ''],
  ['Is it legendary?', c => has(c.supertypes, 'Legendary'), ''],
  ['Is it an Aura or an Equipment?', c => anyOf(c.subtypes, ['Aura', 'Equipment']), 'not an Aura or Equipment'],
  // Mana value (Scryfall's "cmc") cut points, and the cost
  ...[1, 2, 3, 4, 5, 6].map(n => [`Is its mana value ${n} or less?`, c => c.mv <= n, '']),
  ['Does its mana cost have two or more of the same colored symbol (like {U}{U})?', c => c.doubled, 'no doubled colored symbol'],
  // Power and toughness (a creature with a printed number; */* creatures answer no)
  ...[1, 2, 3].map(n => [`Is it a creature with power ${n} or less?`, creatureWith('power', p => p <= n), '']),
  ['Is it a creature with power 5 or more?', creatureWith('power', p => p >= 5), ''],
  ['Is it a creature with toughness 2 or less?', creatureWith('toughness', t => t <= 2), ''],
  ['Is it a creature with toughness 4 or more?', creatureWith('toughness', t => t >= 4), ''],
  ['Is it a creature with toughness greater than its power?', c => has(c.types, 'Creature') && num(c.power) !== null && num(c.toughness) > num(c.power), ''],
  // Keywords on the card's own keyword lines (not ones it gives to others)
  [`Does it have an evergreen keyword (${EVERGREEN.map(x => x.toLowerCase()).join(', ')})?`, c => anyOf(c.keywords, EVERGREEN), 'no evergreen keyword'],
  ['Does it have flying?', kw('Flying'), 'no flying'],
  ['Does it have trample, haste or menace?', c => anyOf(c.keywords, ['Trample', 'Haste', 'Menace']), 'no trample, haste or menace'],
  ['Does it have vigilance, lifelink, first strike or deathtouch?', c => anyOf(c.keywords, ['Vigilance', 'Lifelink', 'First strike', 'Deathtouch']), 'no vigilance, lifelink, first strike or deathtouch'],
  ['Can it make mana?', c => c.makes_mana, 'makes no mana'],
  // Creature types: groups first, then the biggest tribes
  ['Is it a Human?', sub('Human'), 'not a Human'],
  ['Is it a Wizard, Cleric, Shaman, Druid or Warlock?', c => anyOf(c.subtypes, ['Wizard', 'Cleric', 'Shaman', 'Druid', 'Warlock']), 'not a Wizard, Cleric, Shaman, Druid or Warlock'],
  ['Is it a Soldier, Warrior, Knight or Samurai?', c => anyOf(c.subtypes, ['Soldier', 'Warrior', 'Knight', 'Samurai']), 'not a Soldier, Warrior, Knight or Samurai'],
  ['Is it a Zombie, Vampire, Spirit, Horror or Demon?', c => anyOf(c.subtypes, ['Zombie', 'Vampire', 'Spirit', 'Horror', 'Demon']), 'not a Zombie, Vampire, Spirit, Horror or Demon'],
  ['Is it a Beast, Bird, Cat, Insect, Wolf, Snake or Dinosaur?', c => anyOf(c.subtypes, ['Beast', 'Bird', 'Cat', 'Insect', 'Wolf', 'Snake', 'Dinosaur']), 'not a Beast, Bird, Cat, Insect, Wolf, Snake or Dinosaur'],
  ['Is it an Elf, Goblin, Merfolk, Dwarf or Giant?', c => anyOf(c.subtypes, ['Elf', 'Goblin', 'Merfolk', 'Dwarf', 'Giant']), 'not an Elf, Goblin, Merfolk, Dwarf or Giant'],
  ['Is it a Dragon, Angel or Elemental?', c => anyOf(c.subtypes, ['Dragon', 'Angel', 'Elemental']), 'not a Dragon, Angel or Elemental'],
  ['Is it an Elf?', sub('Elf'), 'not an Elf'],
  ['Is it a Goblin?', sub('Goblin'), 'not a Goblin'],
  ['Is it a Zombie?', sub('Zombie'), 'not a Zombie'],
  ['Is it a Wizard?', sub('Wizard'), 'not a Wizard'],
  ['Is it a Soldier?', sub('Soldier'), 'not a Soldier'],
  // Rarity and era (its first printing that wasn't a promo)
  ['Was it common when first printed?', c => c.first_rarity === 'common', ''],
  ['Was it rare or mythic rare when first printed?', c => c.first_rarity === 'rare' || c.first_rarity === 'mythic', ''],
  ['Was it mythic rare when first printed?', c => c.first_rarity === 'mythic', ''],
  ...[1996, 2000, 2003, 2006, 2009, 2012, 2015, 2018, 2020, 2022, 2024].map(y => [`Was it first printed before ${y}?`, c => c.first_year < y, '']),
  ['Was it first printed in a Commander product?', c => c.from_commander, 'not first printed in a Commander product'],
  // Formats and lists (as of the day the cards were fetched)
  ['Is it legal in Standard?', legal('standard'), 'not legal in Standard'],
  ['Is it legal in Pioneer?', legal('pioneer'), 'not legal in Pioneer'],
  ['Is it legal in Modern?', legal('modern'), 'not legal in Modern'],
  ['Is it legal in Pauper?', legal('pauper'), 'not legal in Pauper'],
  ['Is it in the top 1,000 on EDHREC (the most-played cards in Commander)?', c => c.rank !== null && c.rank <= 1000, 'not in the EDHREC top 1,000'],
  ['Is it in the top 5,000 on EDHREC?', c => c.rank !== null && c.rank <= 5000, 'not in the EDHREC top 5,000'],
  ['Is it in the top 12,000 on EDHREC?', c => c.rank !== null && c.rank <= 12000, 'not in the EDHREC top 12,000'],
  // The name
  ['Does its name start with a letter from A to M?', letters('A', 'M'), ''],
  ['Does its name start with a letter from A to F?', letters('A', 'F'), ''],
  ['Does its name start with a letter from N to S?', letters('N', 'S'), ''],
  ['Does its name start with A, B or C?', letters('A', 'C'), ''],
  ['Does its name start with G, H or I?', letters('G', 'I'), ''],
  ['Does its name start with N, O or P?', letters('N', 'P'), ''],
  ['Does its name start with T, U or V?', letters('T', 'V'), ''],
  ['Is its name exactly two words?', c => nameWords(c) === 2, ''],
  ['Does its name have a comma in it?', c => c.name.includes(','), ''],
  ['Does its name have the word "of" or "the" in it?', c => /\b(of|the)\b/i.test(c.name), ''],
  ['Is its name 15 or more characters long?', c => c.name.length >= 15, ''],
];
export const QUESTIONS = Object.fromEntries(BANK.map(([q, f]) => [q, f]));
export const NOT = Object.fromEntries(BANK.filter(r => r[2]).map(([q, , n]) => [q, n]));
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
export function stillFit(pool, s) {
  const tests = s.answers.map(a => [QUESTIONS[a.question], a.answer === 'yes']);
  return pool.filter(c => !s.guessed.includes(c.name) && tests.every(([f, yes]) => !!f(c) === yes));
}

// Cards with the same answers to every question can never be told apart by questions alone.
export function groups(cards) {
  const sig = new Map();
  for (const c of cards) { const k = QS.map(q => QUESTIONS[q](c) ? 1 : 0).join(''); (sig.get(k) ?? sig.set(k, []).get(k)).push(c.name); }
  return [...sig.values()];
}

// The floor: a player who sees the pool and, while more than 8 cards fit, asks whichever
// question splits them most evenly; with 8 or fewer, asks or guesses, whichever is fewer turns
// on average (two or fewer left: code guesses, a turn each). Exact over every card.
export function evenSplitTurns(cards) {
  const ans = QS.map(q => Uint8Array.from(cards, c => QUESTIONS[q](c) ? 1 : 0));
  const best = (set, used) => {
    let bq = -1, bm = 0;
    for (let q = 0; q < ans.length; q++) {
      if (used.has(q)) continue;
      let y = 0; for (const i of set) y += ans[q][i];
      const m = Math.min(y, set.length - y);
      if (m > bm) { bm = m; bq = q; }
    }
    return bq;
  };
  const split = (set, q) => [set.filter(i => ans[q][i]), set.filter(i => !ans[q][i])];
  // total turns over every secret in `set`
  const small = (set, used) => {
    if (set.length === 1) return 1;
    const guess = set.length + small(set.slice(1), used);
    const q = best(set, used);
    if (q < 0) return guess;
    const [a, b] = split(set, q), u = new Set(used).add(q);
    return Math.min(guess, set.length + small(a, u) + small(b, u));
  };
  let max = 0;
  const walk = (set, used, depth) => {
    if (set.length <= SHORTLIST) { const t = small(set, used); max = Math.max(max, depth + (set.length > 1 ? set.length : 1)); return depth * set.length + t; }
    const q = best(set, used);
    if (q < 0) return set.length * (MISS_TURNS); // can't be told apart and too many to guess
    const [a, b] = split(set, q), u = new Set(used).add(q);
    return walk(a, u, depth + 1) + walk(b, u, depth + 1);
  };
  const total = walk(cards.map((_, i) => i), new Set(), 0);
  return { mean: total / cards.length, max, n: cards.length };
}

// Everything code knows on a turn.
export function view(data, s) {
  const pool = poolFor(data, s);
  const asked = new Set(s.answers.map(a => a.question));
  const fitCards = stillFit(pool, s);
  const fit = fitCards.map(c => c.name);
  const short = fit.length <= SHORTLIST;
  // With a shortlist on the table, only the questions that split it (some yes, some no).
  const unasked = QS.filter(q => !asked.has(q) && (!short || new Set(fitCards.map(c => answer(c, q))).size > 1));
  return {
    poolSize: data.cards.length,
    typed: pool.length > data.cards.length,   // a typed card joined the pool
    answers: s.answers,
    wrongGuesses: s.guessed,
    unasked,
    fit,                                        // the cards that still fit (code only; racers get the count)
    shortlist: short ? fit : null,
    turnsLeft: MAX_TURNS - s.turns,
  };
}

// The state every racer gets: the answers, a count, and the shortlist once it's short.
export function stateFor(game) {
  const pool = `${game.poolSize.toLocaleString('en-US')} cards (every nonland paper Magic card with one face, from every era)`;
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
export const askText = 'Which question comes closest to cutting the cards that could still fit in half?';
export const shortText = 'Which move finds the card in the fewest turns: a question that cuts the shortlist in half, or a guess?';

// Code's move, when code can decide alone: two cards or fewer fit (guess one, then the other),
// or no questions are left.
export function codeMove(game) {
  if (game.fit.length <= 2 || !game.unasked.length) return GUESS + game.fit[0];
  return null;
}

// Case ids: 'one:<card>' (a button), 'random' (one random card, settled by resolve()),
// 'type:<any card name>'.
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

// The secret card's name for a case (a typed card that isn't in the pool comes from extra.card).
export function secretName(data, caseId, extra) {
  const { kind, arg } = parseCase(caseId);
  if (kind === 'type') return extra?.card?.name ?? inPool(data, cleanName(arg) ?? '')?.name ?? null;
  return kind === 'one' ? arg : null;
}

let loaded = null;
export default {
  id: 'magic',
  title: 'Magic 20 Questions',
  blurb: 'A secret Magic: The Gathering card, out of about 30,000 (every nonland paper card with one face), or any card you type. Ask yes/no questions; code answers from Scryfall card data. Racers see only how many cards still fit, until 8 or fewer do. Fewest turns wins.',
  steps: 'turns',

  // Kept once per process (or Worker isolate): the cards don't change while it runs.
  load(readJson) {
    return loaded ??= (async () => {
      const d = await readJson('magic/cards.json');
      const cards = d.cards.map(unpack);
      return { source: d.source, fetched: d.fetched, cards, byName: Object.fromEntries(cards.map(c => [c.name, c])) };
    })().catch(e => { loaded = null; throw e; });
  },

  cases: () => [
    ...PICKS.map(x => ({ id: `one:${x}`, label: x })),
    { id: 'random', label: 'Random card' },
  ],

  resolve(data, caseId) {
    if (caseId !== 'random') return caseId;
    return 'one:' + data.cards[Math.floor(Math.random() * data.cards.length)].name;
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
    if (kind !== 'one' || !data.byName[arg]) throw new Error(`Unknown case "${caseId}"`);
    return { ...base, secrets: [arg] };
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
      ...(forced ? { forced, why: game.fit.length <= 2 ? `${game.fit.length} fit → code guesses` : 'no questions left → code guesses' } : {}) };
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

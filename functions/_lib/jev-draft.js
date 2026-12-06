// Jev Draft: Jev reads a Magic draft screen, code picks a card.
//
// The one module with every question and the whole pick table. The demo's
// server (rhyslindmark-website functions/_lib/jev-draft.js), Jev Lens
// (lens/draft.js) and the probe all use a copy of this file: edit it here and
// run `node draft/sync.mjs`.
//
// Jev makes judgments; code decides:
//   1. read   one request, the screen as state: is this a draft pick? and, for
//             every card in the set, is it in the pack on offer? in the picked pile?
//   2. judge  the cards Jev found, with their rules text: removal? does it work
//             with the picked cards? (text only; no image, so the screen can't sway it)
//      boxes  where each pack card is on the screen, to outline the pick (image)
//   3. pick   code: 17lands win rates for power, the picked pile's colors for fit,
//             Jev's removal and synergy answers for what the deck still needs.
//
// No dependencies: runs in a Cloudflare Pages function, a Chrome extension and Node.

export const MODEL = 'jev-1.14.0';
export const ENDPOINT = 'https://api.typesafe.ai/v1/systemone';
export const PRICE_PER_MTOK = 0.042; // input only; output is free
export const YES = 0.7, NO = 0.3;     // TypeSafe's starting thresholds
export const DEFAULT_SET = 'TRK';     // Star Trek, the set on Arena in December 2026
export const VERSION = 'draft-1';     // bump when wording changes, so caches drop old answers

const COLORS = ['W', 'U', 'B', 'R', 'G'];
export const COLOR_NAMES = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };

// ------------------------------------------------------------------ the set
// 17lands has the cards in the draft and their win rates; Scryfall has their
// rules text. Both are public; cache the result (the server keeps it 6 hours).

export async function loadSet(code = DEFAULT_SET, fetchImpl = fetch, { userAgent = 'JevDraftDemo/1.0' } = {}) {
  const r = await fetchImpl(`https://www.17lands.com/card_ratings/data?expansion=${encodeURIComponent(code)}&format=PremierDraft`);
  if (!r.ok) throw new Error(`17lands HTTP ${r.status}`);
  const ratings = await r.json();
  if (!Array.isArray(ratings) || !ratings.length) throw new Error(`17lands has no cards for ${code}`);
  const text = {};
  const names = ratings.map(c => c.name);
  for (let i = 0; i < names.length; i += 75) {
    const s = await fetchImpl('https://api.scryfall.com/cards/collection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': userAgent },
      body: JSON.stringify({ identifiers: names.slice(i, i + 75).map(name => ({ name })) }),
    });
    if (!s.ok) throw new Error(`Scryfall HTTP ${s.status}`);
    for (const c of (await s.json()).data || []) text[c.name] = c;
  }
  return normalizeSet(code, ratings, text);
}

export function normalizeSet(code, ratings, scryfall = {}) {
  const cards = ratings.map((c, i) => {
    const s = scryfall[c.name] || {};
    const face = s.card_faces?.[0] || {};
    return {
      i, name: c.name, colors: c.color || '', rarity: c.rarity, types: (c.types || []).join(', '),
      cost: s.mana_cost ?? face.mana_cost ?? '', cmc: s.cmc ?? null,
      text: s.oracle_text ?? (s.card_faces || []).map(f => f.oracle_text).join(' // '),
      gih: c.ever_drawn_win_rate ?? null, gp: c.win_rate ?? null, alsa: c.avg_seen ?? null,
      img: c.url || '',
    };
  });
  for (const [name, mana] of BASICS) if (!cards.some(c => c.name === name)) cards.push({
    i: cards.length, name, colors: '', rarity: 'basic', types: `Basic Land - ${name}`, cost: '', cmc: 0,
    text: `({T}: Add {${mana}}.)`, gih: null, gp: null, alsa: null, img: '', basic: true,
  });
  const avg = v => v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  const mean = k => avg(cards.map(c => c[k]).filter(x => typeof x === 'number'));
  const stats = { gih: mean('gih'), gp: mean('gp'), alsa: mean('alsa'), withGih: cards.filter(c => c.gih != null).length };
  stats.rarity = rarityPrior(cards, stats, avg);
  return { code, cards, stats };
}

// Basic lands: 17lands doesn't list them, but packs hold them. Without them
// as candidates the read has no right answer for a basic, and says yes to a
// look-alike: a Forest read as Bajor, a nonbasic land (0.73-0.84). So basics
// get pack and box questions like any card, and the one-card-per-image check
// drops the look-alike; they are never judged, scored or picked.
export const BASICS = [['Plains', 'W'], ['Island', 'U'], ['Swamp', 'B'], ['Mountain', 'R'], ['Forest', 'G']];

// What a card with no 17lands data is worth: the average win rate (GIH, else
// GP, in points above the set's average) of the rated cards of its rarity. In
// a set's first weeks most rares and nearly all mythics have no win rate yet,
// and scoring them as an average card (0) undervalues them: rated rares sit
// about 2.5 points above average. A rarity with fewer than RARITY_MIN rated
// cards borrows from the rarity below it (mythic from rare, and so on).
export const RARITY_MIN = 5;
const RARITIES = ['common', 'uncommon', 'rare', 'mythic'];
function rarityPrior(cards, stats, avg) {
  const out = {};
  let below = { pp: 0, n: 0, from: null };
  for (const r of RARITIES) {
    const v = cards.filter(c => c.rarity === r).map(c => winRate(c, stats)).filter(x => x != null);
    below = v.length >= RARITY_MIN ? { pp: avg(v), n: v.length, from: r } : below;
    out[r] = below;
  }
  return out;
}
const winRate = (card, stats) =>
  card.gih != null && stats.gih != null ? (card.gih - stats.gih) * 100
  : card.gp != null && stats.gp != null ? (card.gp - stats.gp) * 100 : null;

// Power in percentage points of win rate above the set's average card.
// GIH WR (games in hand) first; then GP WR (game in pool); then ALSA (how
// early it's taken: one pick earlier is worth about a point); else the
// average rated card of its rarity (above). `pp17` is what 17lands alone
// says: the same, but 0 for a card with no data.
export function power(card, stats) {
  if (card.gih != null && stats.gih != null) return { pp: (card.gih - stats.gih) * 100, source: 'GIH WR', value: card.gih };
  if (card.gp != null && stats.gp != null) return { pp: (card.gp - stats.gp) * 100, source: 'GP WR', value: card.gp };
  if (card.alsa != null && stats.alsa != null) return { pp: stats.alsa - card.alsa, source: 'ALSA', value: card.alsa };
  const prior = stats.rarity?.[card.rarity];
  return prior?.from ? { pp: prior.pp, pp17: 0, source: 'rarity', value: prior.from } : { pp: 0, source: 'no data', value: null };
}

const powerWhy = pw =>
  pw.source === 'no data' ? 'no 17lands data yet'
  : pw.source === 'rarity' ? `no 17lands data yet; the average rated ${pw.value}`
  : `${pw.source} ${pw.source === 'ALSA' ? pw.value.toFixed(1) : (pw.value * 100).toFixed(1) + '%'}`;

// ------------------------------------------------------------------ 1. read

const noul = (instructions, yes, no) => ({ type: 'noul', instructions, ...(yes ? { criteria: { true: yes, false: no } } : {}) });
const label = c => `"${c.name}" (${c.types})`;

export function buildRead(set, screenRef, asset) {
  const questions = {
    // Also the null case for the pack questions. Right after a pick is confirmed
    // the pack flies off and only the picked list is left; without this, the
    // pack questions say yes to the picked cards. (The broader "is this a draft
    // screen?" wording said yes there too, 70-83%.)
    is_draft: noul('Does `screen` show a pack of face-up Magic cards on offer, waiting for the drafter to pick one?',
      'Several face-up cards laid out side by side in a grid, each one available to pick.',
      'No pack is laid out: the screen shows only the list of cards already picked, a single card moving away, a game, a menu or a deck builder.'),
    // The null case for the pool questions: on pick 1 there is no picked pile,
    // and "is X among the picked cards?" has nothing to look at.
    has_pool: noul('Does `screen` show cards the drafter has already picked?',
      'A row, column or stack of cards already taken, often labeled with a count, beside or below the pack.',
      'Only the pack on offer is visible, as on the first pick, or the picks are hidden.'),
  };
  for (const c of set.cards) {
    // "Card images in the grid", with the picked list named as the case that
    // doesn't count: as a pick is confirmed, the grid empties while the list
    // stays, and "one of the cards in the pack on offer?" said yes (0.86-0.96)
    // to picked cards listed by name.
    questions[`pack_${c.i}`] = noul(`Is the card ${label(c)} one of the full card images in the grid of cards on offer in \`screen\`?`,
      'Its card image, with art and rules text, is in the grid of cards the drafter can pick from.',
      'None of the card images in that grid is this card. A row with its name in the list of cards already picked does not count.');
    questions[`pool_${c.i}`] = noul(`Is the card ${label(c)} among the cards already picked in \`screen\`?`);
  }
  return { model: MODEL, state: { screen: screenRef }, assets: { [screenRef]: asset }, questions };
}

function noulOf(a, id) {
  const x = a?.[id];
  if (!x || typeof x.noul !== 'number') throw new Error(`Jev returned no answer for ${id}`);
  return x.noul;
}

// A missing answer is an error, never a "no".
// A draft pick on screen: is_draft not a "no", and at least 3 pack cards read.
// On LSV's stream, frames with a pack came back at 74-97% and frames after the
// pick (pack gone, picked list left) at 10-26%; the unsure band still counts as a
// draft when the cards are there.
export const MIN_PACK = 3;
export const isDraftScreen = read => read.is_draft > NO && read.pack.length >= MIN_PACK;

export function readRead(data, set) {
  const a = data.answers;
  const pick = kind => set.cards.map(c => ({ card: c, p: noulOf(a, `${kind}_${c.i}`) })).filter(x => x.p > NO).sort((x, y) => y.p - x.p);
  const has_pool = noulOf(a, 'has_pool'), is_draft = noulOf(a, 'is_draft');
  // Every answer is checked (a missing one throws), then the null cases apply:
  // no pack laid out (is_draft <= NO) or no picked pile (has_pool <= NO) means
  // those reads are ignored, not trusted.
  const packAll = pick('pack'), poolAll = pick('pool');
  const pack = is_draft > NO ? packAll : [];
  const pool = has_pool > NO ? poolAll : [];
  return {
    is_draft, has_pool,
    pack: pack.filter(x => x.p >= YES), pool: pool.filter(x => x.p >= YES),
    unsure: [...pack, ...pool].filter(x => x.p < YES).map(x => ({ name: x.card.name, p: x.p, where: pack.includes(x) ? 'pack' : 'picked' })),
    usage: usage(data),
  };
}

// ------------------------------------------------------------------ 2. judge
// Rules text from Scryfall, per card, inside each question, so every question
// is about one named card.

const cardLine = c => `"${c.name}" ${c.cost} (${c.types}): ${c.text || 'no rules text'}`.replace(/\s+/g, ' ').trim();

export const JUDGE = {
  removal: c => noul(`Does this card remove or neutralize an opponent's creature? ${cardLine(c)}`,
    'It destroys, exiles, deals damage to, shrinks, taps down, steals or bounces a creature the opponent controls, or makes it unable to attack or block.',
    'It does none of that to an opponent\'s creature: a creature with no such ability, card draw, a pump spell for your own creature, or a land.'),
  synergy: c => noul(`Would this card make a deck built from the cards in \`picked\` stronger than its raw power suggests? ${cardLine(c)}`,
    'It shares a creature type, mechanic or plan with several picked cards, or is a payoff or enabler for them.',
    'It would make the deck only on its own merits; nothing in it connects to the picked cards.'),
};

const notBasic = list => list.filter(x => !x.card.basic);

export function buildJudge(packAll, poolAll) {
  const pack = notBasic(packAll), pool = notBasic(poolAll);
  const questions = {};
  pack.forEach(({ card: c }) => {
    questions[`removal_${c.i}`] = JUDGE.removal(c);
    if (pool.length) questions[`synergy_${c.i}`] = JUDGE.synergy(c);
  });
  pool.forEach(({ card: c }) => { questions[`pool_removal_${c.i}`] = JUDGE.removal(c); });
  return { model: MODEL, state: { picked: pool.map(({ card }) => cardLine(card)) }, questions };
}

export function readJudge(data, packAll, poolAll) {
  const pack = notBasic(packAll), pool = notBasic(poolAll);
  const a = data.answers, out = { removal: {}, synergy: {}, pool_removal: {} };
  pack.forEach(({ card: c }) => {
    out.removal[c.i] = noulOf(a, `removal_${c.i}`);
    if (pool.length) out.synergy[c.i] = noulOf(a, `synergy_${c.i}`);
  });
  pool.forEach(({ card: c }) => { out.pool_removal[c.i] = noulOf(a, `pool_removal_${c.i}`); });
  out.usage = usage(data);
  return out;
}

// Where each pack card is, to outline Jev's pick on the screen. A Box always
// answers, so code draws one only for a card the read stage found (p >= YES).
//
// The same request asks which card the drafter has selected: Arena raises and
// outlines a card once it's clicked, before the pick is confirmed. That is how
// Jev Lens knows what a streamer took. A Choice always picks, so a companion
// Noul says whether any card is selected.
export function buildBoxes(pack, screenRef, asset) {
  const questions = {};
  pack.forEach(({ card: c }) => { questions[`box_${c.i}`] = { type: 'box', instructions: `Where is the card "${c.name}" in \`screen\`?` }; });
  if (pack.length >= 2) {
    questions.any_selected = noul('In `screen`, has the drafter selected one card in the pack, so it stands out from the others?',
      'One card is highlighted, outlined, raised or enlarged compared with the rest of the pack.',
      'Every card in the pack looks the same; none is highlighted.');
    questions.selected = { type: 'choice', instructions: 'Which card in the pack in `screen` has the drafter selected?',
      criteria: Object.fromEntries(pack.map(({ card: c }) => [c.name, `The card named "${c.name}" is highlighted, outlined or raised.`])) };
  }
  return { model: MODEL, state: { screen: screenRef }, assets: { [screenRef]: asset }, questions };
}

export function readBoxes(data, pack) {
  const out = {};
  pack.forEach(({ card: c }) => {
    const b = data.answers?.[`box_${c.i}`]?.box;
    if (b && ['top', 'bottom', 'left', 'right'].every(k => typeof b[k] === 'number')) out[c.i] = b;
  });
  let selected = null;
  if (pack.length >= 2) {
    const any = noulOf(data.answers, 'any_selected'), ch = data.answers?.selected;
    if (!ch?.probabilities) throw new Error('Jev returned no answer for selected');
    const [name, p] = Object.entries(ch.probabilities).sort((x, y) => y[1] - x[1])[0];
    selected = { any, name: any >= YES ? name : null, p };
  }
  return { boxes: out, selected, usage: usage(data) };
}

// ------------------------------------------------------------------ 3. pick
// The table. Every term is in percentage points of win rate, so the reasons
// add up to the score shown.
//
//   power      17lands, above (or below) the set's average card
//   off color  -5 per color outside the picked pile's top two, times commitment
//   removal    +1.5 when Jev says it's removal (>= 0.7) and the pile has fewer
//              than 3 removal spells, times commitment
//   synergy    +1.5 when Jev says it works with the pile (>= 0.7), from pick 2.
//              Not scaled by commitment: a drafter's plan starts with the first
//              cards, and the question already asks about the cards picked, so
//              with one or two picked it is rarely a yes.
//   commitment 0 for the first 3 picks, rising to 1 by pick 13 (the pile's
//              size, counted in code from what Jev read)
//
// Unsure answers (0.3 to 0.7) add nothing and are listed as unsure.

export const TABLE = { offColor: 5, removal: 1.5, synergy: 1.5, removalTarget: 3, commitFrom: 3, commitFull: 13 };

export function lane(pool, stats) {
  const weight = Object.fromEntries(COLORS.map(c => [c, 0]));
  for (const { card } of pool) {
    const w = 1 + Math.max(0, power(card, stats).pp) / 3; // better cards pull harder
    for (const c of card.colors) if (c in weight) weight[c] += w;
  }
  const order = COLORS.filter(c => weight[c] > 0).sort((a, b) => weight[b] - weight[a]);
  return { colors: order.slice(0, 2), weight };
}

// One card image, one card. Jev can say yes to two similar cards (two
// Picards) for a single image; then both boxes land on it. Where two pack
// cards' boxes overlap by at least SAME_IMAGE_IOU (neighbors in the grid
// overlap about 0.15, the two Picards 0.7), code keeps the stronger read.
export const SAME_IMAGE_IOU = 0.5;
const iou = (a, b) => {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (w <= 0 || h <= 0) return 0;
  const area = r => (r.right - r.left) * (r.bottom - r.top);
  return w * h / (area(a) + area(b) - w * h);
};
export function oneCardPerImage(pack, boxes = {}) {
  const keep = [], dropped = [];
  for (const x of [...pack].sort((a, b) => b.p - a.p)) {
    const b = boxes[x.card.i];
    const twin = b && keep.find(k => boxes[k.card.i] && iou(b, boxes[k.card.i]) >= SAME_IMAGE_IOU);
    if (twin) dropped.push({ name: x.card.name, p: x.p, same_image_as: twin.card.name }); else keep.push(x);
  }
  return { pack: pack.filter(x => keep.includes(x)), dropped };
}

export const commitment = n => Math.max(0, Math.min(1, (n - TABLE.commitFrom) / (TABLE.commitFull - TABLE.commitFrom)));

export function pick(set, packRead, pool, judge = {}, boxes) {
  const { pack: seen, dropped } = boxes ? oneCardPerImage(packRead, boxes) : { pack: packRead, dropped: [] };
  const pack = notBasic(seen), basics = seen.filter(x => x.card.basic).map(x => x.card.name);
  const n = pool.length;
  const k = commitment(n);
  const ln = lane(pool, set.stats);
  const removalInPile = Object.values(judge.pool_removal || {}).filter(p => p >= YES).length;
  const rows = pack.map(({ card: c, p }) => {
    const pw = power(c, set.stats);
    const terms = [{ name: 'power', pp: pw.pp, why: powerWhy(pw) }];
    const off = ln.colors.length === 2 ? [...c.colors].filter(x => !ln.colors.includes(x)) : [];
    if (off.length && k > 0) terms.push({ name: 'off color', pp: -TABLE.offColor * off.length * k, why: `${off.map(x => COLOR_NAMES[x]).join(' and ')}, outside ${ln.colors.map(x => COLOR_NAMES[x]).join('-')}` });
    const rem = judge.removal?.[c.i], syn = judge.synergy?.[c.i];
    if (rem >= YES && removalInPile < TABLE.removalTarget && k > 0) terms.push({ name: 'removal', pp: TABLE.removal * k, why: `removal, and the pile has ${removalInPile}` });
    if (syn >= YES && n > 0) terms.push({ name: 'synergy', pp: TABLE.synergy, why: 'works with the picked cards' });
    const unsure = [];
    if (rem > NO && rem < YES) unsure.push('removal');
    if (syn > NO && syn < YES) unsure.push('synergy');
    return { card: c, read: p, power: pw, terms, unsure, removal: rem, synergy: syn, score: terms.reduce((s, t) => s + t.pp, 0) };
  }).sort((a, b) => b.score - a.score);
  const pp17 = r => r.power.pp17 ?? r.power.pp;
  const byPower = [...rows].sort((a, b) => pp17(b) - pp17(a));
  return {
    picks_made: n, commitment: k, lane: ln.colors, removal_in_pile: removalInPile, dropped, basics,
    rows, pick: rows[0] || null,
    data_top: byPower[0] || null, // what 17lands alone would take (no data = 0, no rarity)
  };
}

// What a drafter took between two frames: the card that joined the picked pile.
export function tookBetween(prevPool, pool) {
  const before = new Set(prevPool.map(x => x.card.name));
  const added = pool.filter(x => !before.has(x.card.name));
  return added.length === 1 ? added[0].card : null;
}

function usage(data) {
  const tokens = data?.usage?.input_tokens || 0;
  return { tokens, cost: tokens * PRICE_PER_MTOK / 1e6 };
}

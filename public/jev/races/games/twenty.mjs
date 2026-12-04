// 20 Questions down WordNet's noun tree. One secret noun per race, the same for every lane.
// The world supplies the moves, the way WikiRace's links do: each turn the options are the
// kinds of thing under where you are ("animal", "plant", "made by people"…), and nobody sees a
// pool. Code asks "Is it a <option>?" and answers from the tree: yes moves you down into it,
// no crosses it off. When you're at a noun that has kinds under it (dog: hound, terrier), one
// option is the noun itself. At the bottom the options are nouns, so picking one is the guess.
// The tree: Princeton WordNet 3.1, cut down to ~1,200 familiar nouns (data/wordnet/build.mjs).
//
// Who decides what:
//   racer  (one Choice) Which of these kinds of thing is the secret most likely to be? A common-
//          sense prior, not "split evenly": each question only confirms or rules out one branch.
//   code   answers from the tree; crosses off; if one option is left, steps into it (no turn)
//          or, if it's a noun, guesses it (`forced`, a turn, like 20 Questions' last guess)
//
// Type a noun: the server looks it up in WordNet (data/wordnet/index.json) and takes its most
// common sense (or the one You pick), hung from its nearest ancestor in the tree. A noun that
// isn't in WordNet is placed by Jev, one Choice per level ("Which of these is a <noun> a kind
// of?"), the only time a model answers. Either way the noun goes in the game state (`s.custom`),
// so `move` can rebuild any turn from `s` alone.
//
// Pure module: no Node or browser APIs. The server, CLI, Pages function and browser all run it.

export const MAX_TURNS = 20;
export const MISS_TURNS = MAX_TURNS + 5;
export const ITSELF = ' itself';
export const HERE = 'none of these: right here';

// ---------- the tree ----------

// tree.json: nodes [name, parent, noun (1 = a guess), gloss]; node 0 is the root.
export function prep(t) {
  const kids = t.nodes.map(() => []);
  t.nodes.forEach(([, p], i) => { if (p >= 0) kids[p].push(i); });
  const nounByName = {};
  t.nodes.forEach(([name, , noun], i) => { if (noun) nounByName[name] ??= i; });
  return { ...t, kids, nounByName };
}

// The tree this game plays: with a typed noun hung in it. custom: { name, gloss, parent, via }
// (a new leaf under `parent`) or { node, name, gloss, via } (an existing kind, now a guess too).
const CUSTOM = -2;
const name = (t, i) => (i === CUSTOM ? t.custom.name : t.nodes[i][0]);
const gloss = (t, i) => (i === CUSTOM ? t.custom.gloss : t.nodes[i][3]);
const isNoun = (t, i) => i === CUSTOM || !!t.nodes[i][2] || t.custom?.node === i;
const kidsOf = (t, i) => (i === CUSTOM ? [] : t.custom?.parent === i ? [...t.kids[i], CUSTOM] : t.kids[i]);
export function treeFor(data, s) {
  if (!s.custom) return data;
  return { ...data, custom: checkCustom(data, s.custom) };
}

// A typed noun: trimmed, lower case, at most 40 characters. null if it isn't usable.
export function cleanThing(x) {
  if (typeof x !== 'string') return null;
  const t = x.trim().toLowerCase().replace(/\s+/g, ' ');
  return t.length && t.length <= 40 && /^[\p{L}\p{N}][\p{L}\p{N} '’.&-]*$/u.test(t) ? t : null;
}
// A typed noun's place, as it came back from a browser: only sane values.
export function checkCustom(data, c) {
  const okNode = i => Number.isInteger(i) && i >= 0 && i < data.nodes.length;
  const ok = c && typeof c === 'object' && cleanThing(c.name) === c.name && typeof c.gloss === 'string' && c.gloss.length <= 200 &&
    ['wordnet', 'jev'].includes(c.via) && (c.node !== undefined ? okNode(c.node) && c.parent === undefined : okNode(c.parent));
  if (!ok) throw new Error('Bad typed noun');
  return c.node !== undefined ? { node: c.node, name: c.name, gloss: c.gloss, via: c.via } : { parent: c.parent, name: c.name, gloss: c.gloss, via: c.via };
}

// Is node `i` (or the typed noun) inside node `a`'s branch?
function within(t, i, a) {
  if (i === CUSTOM) return a === CUSTOM || within(t, t.custom.parent, a);
  for (let x = i; x >= 0; x = t.nodes[x][1]) if (x === a) return true;
  return false;
}
// The secret's node: a tree noun, a kind made a guess, or the typed leaf.
const secretOf = (t, s) => (s.custom ? (s.custom.node ?? CUSTOM) : s.secret);

// ---------- a turn ----------

// The options where you stand: the kinds under it that aren't crossed off, and the noun itself
// if it's a noun. Each option: { name (unique at this node), node, self }.
export function optionsAt(t, s) {
  const opts = kidsOf(t, s.at).filter(k => !s.ruled.includes(k)).map(k => ({ node: k, self: false, name: name(t, k) }));
  if (s.at > 0 && isNoun(t, s.at) && !s.ruled.includes('self')) opts.push({ node: s.at, self: true, name: name(t, s.at) + ITSELF });
  const seen = {};
  for (const o of opts) if ((seen[o.name] = (seen[o.name] ?? 0) + 1) > 1) o.name += ` (${gloss(t, o.node).slice(0, 40)})`;
  return opts;
}
const isGuess = (t, o) => o.self || !kidsOf(t, o.node).length;

// What code asks for an option: a guess ("Is it a frog?"), a kind ("Is it a kind of bird?"), a
// noun with kinds under it ("Is it a dog, or a kind of dog?"), or the noun itself.
const TOP_ASK = { 'made by people': 'something made by people', 'food or drink': 'food or drink', 'body part': 'a part of a body', person: 'a person' };
const an = w => (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w;
export function question(t, o) {
  const n = name(t, o.node);
  if (o.self) return `Is it ${an(n)} itself (not a kind of ${n})?`;
  if (t.nodes[o.node]?.[1] === 0) return `Is it ${TOP_ASK[n] ?? an(n)}?`;
  if (!kidsOf(t, o.node).length) return `Is it ${an(n)}?`;
  return isNoun(t, o.node) ? `Is it ${an(n)}, or a kind of ${n}?` : `Is it a kind of ${n}?`;
}

export const pathNames = (t, s) => s.path.map(i => name(t, i));
export function stateFor(t, s) {
  return {
    game: 'I am thinking of one common thing (a noun). Each turn, pick which kind of thing it is; I answer yes or no. Yes takes you into that kind, no crosses it off. Find it in as few turns as possible.',
    path: pathNames(t, s).length ? pathNames(t, s).join(' > ') : '(start)',
    ...(s.ruled.length ? { ruled_out_here: s.ruled.map(k => (k === 'self' ? name(t, s.at) + ITSELF : name(t, k))) } : {}),
    turns_left: MAX_TURNS - s.turns,
  };
}
// The one judgment, the same for every racer (Jev, the LLMs, You).
export const askText = 'Which of these kinds of thing is the secret most likely to be?';
const shortGloss = g => (g.length > 60 ? g.slice(0, 57).replace(/\s+\S*$/, '') + '…' : g);

// ---------- Jev places a noun that isn't in WordNet ----------

// One step of the walk down: the Choice at the node `path` leads to, or null when it's done
// (Jev picked "right here", or the node has nothing under it). path: the option names so far.
function walk(data, path) {
  let at = 0;
  for (const p of path) {
    if (p === HERE) return { at, done: true };
    const k = data.kids[at].find(k => data.nodes[k][0] === p);
    if (k === undefined) throw new Error('Bad placement path');
    at = k;
  }
  return { at, done: !data.kids[at].length };
}
export function placeTurn(data, thing, path = []) {
  const t = cleanThing(thing);
  if (!t || !Array.isArray(path) || path.length > 12) return null;
  const { at, done } = walk(data, path);
  if (done) return null;
  const names = data.kids[at].map(k => data.nodes[k][0]);
  const opts = [...new Set(names)].map(n => ({ name: n, about: shortGloss(data.nodes[data.kids[at][names.indexOf(n)]][3]) }));
  if (at > 0) opts.push({ name: HERE, about: `a ${t} is a kind of ${data.nodes[at][0]}, but none of these` });
  const question = `Which of these is a ${t} a kind of?`;
  const state = { thing: t, ...(at > 0 ? { so_far: walkNames(data, path).join(' > ') } : {}) };
  return {
    ask: { thing: t, path },
    turn: {
      state, question, options: opts,
      jev: { state, questions: { kind: { type: 'choice', instructions: question, criteria: Object.fromEntries(opts.map(o => [o.name, o.about])) } },
        decide: a => ({ move: a.kind.choice, probs: a.kind.probabilities }) },
    },
  };
}
const walkNames = (data, path) => path.filter(p => p !== HERE);
// Where the walk ended: the typed noun, hung from that node.
export function placed(data, thing, path) {
  const { at } = walk(data, path);
  return { name: cleanThing(thing), gloss: `placed by Jev: a kind of ${data.nodes[at][0]}`, parent: at, via: 'jev' };
}
// The server's move endpoint calls this with { oracle: { thing, path } }.
export const oracleFor = (data, _category, thing, path) => placeTurn(data, thing, path ?? []);

// ---------- WordNet lookup for a typed noun ----------

// A typed noun needs a lookup before the race: its name, sense (1 = the most common) and
// the key its recording is filed under. 'type:bat' or 'type:bat#2'.
export function lookupFor(data, caseId) {
  const { kind, arg } = parseCase(caseId);
  if (kind !== 'type') return null;
  const [text, n] = arg.split('#');
  const thing = cleanThing(text);
  if (!thing) throw new Error('Type a noun (letters and spaces, up to 40 characters)');
  const sense = Math.max(1, Math.min(30, parseInt(n, 10) || 1));
  return { name: thing, sense, arg: `${thing}#${sense}`, key: { lookup: 'wordnet', name: thing, sense } };
}
// The lookup: { noun: { name, gloss, parent | node, via, sense, senses } } from the index, or
// { noun: null } when WordNet has no concrete sense of it (then Jev places it).
let indexCache = null;
export async function lookup({ readJson }, l, data) {
  indexCache ??= await readJson('wordnet/index.json');
  const ids = indexCache.words[l.name];
  if (!ids) return { noun: null };
  const senses = ids.map(i => indexCache.senses[i][0]);
  const k = Math.min(l.sense, ids.length) - 1;
  const [g, at, self] = indexCache.senses[ids[k]];
  const base = { name: l.name, gloss: g, via: 'wordnet', sense: k + 1, senses };
  if (self) return { noun: { ...base, node: at, inTree: !!data.nodes[at][2] } };
  return { noun: { ...base, parent: at } };
}

// The secret, for the page's reveal: its name, gloss, path down the tree and (typed) how it
// got there. extra: the race's { noun } for a typed noun.
export function secretInfo(data, caseId, extra) {
  const { kind, arg } = parseCase(caseId);
  const n = extra?.noun;
  let at, nm, gl;
  if (kind === 'type' && n) { at = n.node ?? n.parent; nm = n.name; gl = n.gloss; }
  else { at = data.nounByName[arg]; if (at === undefined) return null; nm = data.nodes[at][0]; gl = data.nodes[at][3]; }
  const path = [];
  for (let x = at; x > 0; x = data.nodes[x][1]) path.unshift(data.nodes[x][0]);
  if (n?.node === undefined && kind === 'type') path.push(nm);
  return { name: nm, gloss: gl, path, via: n?.via, sense: n?.sense, senses: n?.senses };
}

// ---------- the game ----------

export function parseCase(caseId) {
  const [kind, ...rest] = String(caseId).split(':');
  return { kind, arg: rest.join(':') };
}

export default {
  id: 'twenty',
  title: '20 Questions',
  blurb: "One secret noun. Each turn, pick which kind of thing it is from the kinds WordNet lists under where you are; code answers yes (go in) or no (cross it off). Nobody sees a list of nouns. Fewest turns wins.",
  steps: 'turns',

  async load(readJson) { return prep(await readJson('wordnet/tree.json')); },

  cases: data => [
    ...data.picks.map(x => ({ id: 'one:' + x, label: x })),
    { id: 'random', label: 'Random' },
  ],

  resolve(data, caseId) {
    if (caseId !== 'random') return caseId;
    const nouns = data.nodes.map((n, i) => i).filter(i => data.nodes[i][2]);
    return 'one:' + data.nodes[nouns[Math.floor(Math.random() * nouns.length)]][0];
  },

  lookupFor,
  lookup,
  oracleFor,
  placeTurn,
  placed,

  // extra: { noun } from lookup (or placed()), for a typed noun.
  init(data, caseId, extra) {
    const { kind, arg } = parseCase(caseId);
    const base = { at: 0, path: [], ruled: [], turns: 0, log: [], result: null };
    if (kind === 'type') {
      const n = extra?.noun;
      if (!n) throw new Error(`No place yet for “${arg}”`);
      if (n.node !== undefined && data.nodes[n.node][2]) return { ...base, secret: n.node, typed: { name: n.name, gloss: n.gloss, via: n.via, sense: n.sense, senses: n.senses } };
      const custom = checkCustom(data, n.node !== undefined ? { node: n.node, name: n.name, gloss: n.gloss, via: n.via } : { parent: n.parent, name: n.name, gloss: n.gloss, via: n.via });
      return { ...base, custom, typed: { name: n.name, gloss: n.gloss, via: n.via, sense: n.sense, senses: n.senses } };
    }
    const i = kind === 'one' ? data.nounByName[arg] : undefined;
    if (i === undefined) throw new Error(`Unknown case "${caseId}"`);
    return { ...base, secret: i };
  },

  done: s => !!s.result,

  turn(data, s) {
    const t = treeFor(data, s);
    const opts = optionsAt(t, s);
    const state = stateFor(t, s);
    const options = opts.map(o => ({ name: o.name, about: shortGloss(gloss(t, o.node)) }));
    const jev = {
      state,
      questions: { pick: { type: 'choice', instructions: askText, criteria: Object.fromEntries(options.map(o => [o.name, o.about])) } },
      decide: a => ({ move: a.pick.choice, probs: a.pick.probabilities, why: `${options.length} options` }),
    };
    const forced = opts.length === 1 && isGuess(t, opts[0]) ? opts[0].name : null;
    return { state, question: askText, options, jev, level: pathNames(t, s).at(-1) ?? 'start',
      ...(forced ? { forced, why: 'one left → code guesses' } : {}) };
  },

  apply(data, s, move) {
    const t = treeFor(data, s);
    const secret = secretOf(t, s);
    const turns = s.turns + 1;
    const o = optionsAt(t, s).find(o => o.name === move);
    const finish = (solved, note) => ({ s: { ...s, turns, result: { secret: name(t, secret), gloss: gloss(t, secret), turns: solved ? turns : MISS_TURNS, solved } }, note, round: { solved } });
    let out;
    if (!o) {
      out = { s: { ...s, turns }, note: `not a legal move: ${String(move).slice(0, 60)}` };
    } else if (isGuess(t, o)) {
      if (o.node === secret) return finish(true, `${question(t, o)} Yes! (${turns} turns)`);
      out = { s: { ...s, turns, ruled: [...s.ruled, o.self ? 'self' : o.node], log: [...s.log, { q: o.name, a: 'no' }] }, note: `${question(t, o)} no` };
    } else if (within(t, secret, o.node)) {
      out = { s: { ...s, turns, at: o.node, path: [...s.path, o.node], ruled: [], log: [...s.log, { q: o.name, a: 'yes' }] }, note: `${question(t, o)} yes` };
    } else {
      out = { s: { ...s, turns, ruled: [...s.ruled, o.node], log: [...s.log, { q: o.name, a: 'no' }] }, note: `${question(t, o)} no` };
    }
    // One kind left after a no: it must be that, so step in without spending a turn.
    for (let left = optionsAt(t, out.s); left.length === 1 && !isGuess(t, left[0]); left = optionsAt(t, out.s)) {
      out.s = { ...out.s, at: left[0].node, path: [...out.s.path, left[0].node], ruled: [] };
      out.note += ` · only ${left[0].name} left, so in`;
    }
    if (turns >= MAX_TURNS) return finish(false, `Out of turns. It was ${name(t, secret)}. (counts as ${MISS_TURNS})`);
    return out;
  },

  result(s) {
    const r = s.result ?? { turns: MISS_TURNS, solved: false, secret: '?' };
    return { score: -r.turns, turns: r.turns, solved: r.solved ? 1 : 0, headline: `${r.turns} turns`, detail: `${r.secret}: ${r.solved ? r.turns : 'missed'}` };
  },
};

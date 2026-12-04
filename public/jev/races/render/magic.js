// Magic 20 Questions look for the race page (games/magic.mjs). Every race is one secret card,
// the same for every lane. The audience sees it above the lanes for the whole race (Scryfall's
// image, uncropped, with the artist's credit), the way WikiRace shows the goal article; the
// racers never do. Each lane draws a card of what it knows so far, filling in toward it.
import { askText, cleanName, GUESS, SHORTLIST, PICKS, NOT, poolFor, stillFit, secretName, imageUrl, num, firstLetter } from '../games/magic.mjs';

const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// In place of the dropdown: the question every racer answers, a box to type any card, and one
// button per famous card (plus a random one), each starting a race.
export function picker({ data }) {
  return `<div class="asked">Every racer is asked: <b>“${esc(askText)}”</b> <span class="muted">Out of ${data.cards.length.toLocaleString('en-US')} cards. Code answers from Scryfall's card data. Racers see only how many cards still fit, until ${SHORTLIST} or fewer do; then they see the shortlist and can guess.</span></div>
    <form class="typeany"><input type="text" maxlength="80" autocomplete="off" aria-label="Type any card"
      placeholder="Type any Magic card: Atraxa, Grand Unifier…"><button>Race</button></form>
    <div class="pickcat"><b>One card</b>
      ${PICKS.filter(x => data.byName[x]).map(x => `<button class="chip pick" data-case="one:${esc(x)}">${esc(x)}</button>`).join('')}
      <button class="chip pick rand" data-case="random">Random card</button></div>`;
}
export const typedCase = text => `type:${text}`;

const cardFor = (data, name, extra) => data.byName[name] ?? (extra?.card?.name === name ? extra.card : null);

// Above the lanes, for the whole race: the secret card. Never cropped, artist credited, as
// Scryfall and Wizards ask.
export function board({ data, caseId, extra }) {
  const c = cardFor(data, secretName(data, caseId, extra), extra);
  if (!c) return '';
  return `<div class="mtg-row"><figure class="mtg-card">
      <a href="https://scryfall.com/search?q=${encodeURIComponent(`!"${c.name}"`)}" target="_blank" rel="noopener"><img src="${esc(imageUrl(c.id))}" alt="${esc(c.name)}"></a>
      <figcaption class="mtg-cap"><b>${esc(c.name)}</b> <span class="muted">· the secret (the racers can't see it)</span><br><span class="muted">Illustrated by ${esc(c.artist)}</span></figcaption></figure></div>
    <div class="muted mtg-credit">Card image and data from <a href="https://scryfall.com" target="_blank" rel="noopener">Scryfall</a>. Magic: The Gathering is © Wizards of the Coast; this page isn't made or endorsed by them.</div>`;
}

// ---------- the "what it knows" card ----------

// What the answers so far pin down: every fact shared by all the cards that still fit. The
// secret always fits, so every fact shown is one the secret has.
const COLORS = [['W', 'white'], ['U', 'blue'], ['B', 'black'], ['R', 'red'], ['G', 'green']];
const TYPES = [['Creature', 'a creature'], ['Artifact', 'an artifact'], ['Enchantment', 'an enchantment'], ['Instant', 'an instant'], ['Sorcery', 'a sorcery'], ['Planeswalker', 'a planeswalker']];
const RANKS = [1000, 5000, 12000];
const FORMATS = [['standard', 'Standard'], ['pioneer', 'Pioneer'], ['modern', 'Modern'], ['pauper', 'Pauper']];
const all = (cs, f) => cs.every(f), none = (cs, f) => !cs.some(f);
const same = (cs, f) => { const v = f(cs[0]); return cs.every(c => f(c) === v) ? v : undefined; };
const common = lists => lists.reduce((a, l) => a.filter(x => l.includes(x)));
function span(lo, hi, floor, ceil, fmt = String) { // a known range, as short as it goes; null if nothing's known
  if (lo === hi) return fmt(lo);
  if (lo <= floor && hi >= ceil) return null;
  if (lo <= floor) return `≤ ${fmt(hi)}`;
  if (hi >= ceil) return `≥ ${fmt(lo)}`;
  return `${fmt(lo)}–${fmt(hi)}`;
}

export function knows(data, s) {
  const pool = poolFor(data, s);
  const fit = stillFit(pool, s);
  if (!fit.length) return null;
  const k = { fit: fit.length, pool: pool.length };
  // colors (by color identity, as the questions ask)
  k.colors = Object.fromEntries(COLORS.map(([x]) => [x, all(fit, c => c.identity.includes(x)) ? 'in' : none(fit, c => c.identity.includes(x)) ? 'out' : '?']));
  k.identity = same(fit, c => c.identity);           // undefined until it's pinned down
  // type line
  const supers = common(fit.map(c => c.supertypes)), types = common(fit.map(c => c.types)), subs = common(fit.map(c => c.subtypes));
  const sameSubs = same(fit, c => c.subtypes.join(' ')) !== undefined;
  const left = [...supers, ...types].join(' ');
  const anySubs = fit.some(c => c.subtypes.length);
  k.typeLine = !left ? null : left + (anySubs ? ` — ${subs.length ? subs.join(' ') + (sameSubs ? '' : ' …') : '?'}` : '');
  // numbers
  const mvs = fit.map(c => c.mv);
  k.mv = span(Math.min(...mvs), Math.max(...mvs), 0, 10);
  if (all(fit, c => c.types.includes('Creature'))) {
    const ps = fit.map(c => num(c.power)), ts = fit.map(c => num(c.toughness));
    k.pt = [ps.includes(null) ? null : span(Math.min(...ps), Math.max(...ps), 0, 10), ts.includes(null) ? null : span(Math.min(...ts), Math.max(...ts), 0, 10)];
  }
  const ys = fit.map(c => c.first_year), y0 = Math.min(...pool.map(c => c.first_year)), y1 = Math.max(...pool.map(c => c.first_year));
  k.era = span(Math.min(...ys), Math.max(...ys), y0, y1);
  const rar = [...new Set(fit.map(c => c.first_rarity))];
  k.rarity = rar.length === 1 ? rar[0] : rar.every(r => r === 'rare' || r === 'mythic') ? 'rare+' : rar.every(r => r === 'common' || r === 'uncommon') ? 'common/uncommon' : null;
  // the name: its first letter, or the range of first letters left
  const ls = fit.map(firstLetter).filter(Boolean).sort();
  const width = ls.length ? ls.at(-1).charCodeAt(0) - ls[0].charCodeAt(0) : 99;
  k.letter = width > 7 ? null : width === 0 ? ls[0] + '…' : `${ls[0]}–${ls.at(-1)}…`;   // only once it's narrow
  k.name = fit.length === 1 ? fit[0].name : null;
  // the text box: keywords, then other facts
  k.keywords = common(fit.map(c => c.keywords));
  k.facts = [];
  if (all(fit, c => c.makes_mana)) k.facts.push('makes mana');
  const legalIn = FORMATS.filter(([f]) => all(fit, c => c.legal[f] === 'legal')).map(([, n]) => n);
  if (legalIn.length) k.facts.push(`legal in ${legalIn.join(', ')}`);
  const top = RANKS.find(r => all(fit, c => c.rank !== null && c.rank <= r));
  if (top) k.facts.push(`EDHREC top ${top.toLocaleString('en-US')}`);
  if (all(fit, c => c.from_commander)) k.facts.push('first printed in a Commander product');
  // "not:" notes: colors and types none of them have (unless the frame or type line already
  // says so), then what a "no" answer said
  k.not = [];
  const outColors = COLORS.filter(([x]) => k.colors[x] === 'out').map(([, n]) => n);
  if (k.identity === undefined && outColors.length) k.not.push(outColors.join(', '));
  // once a type is known, only the types that could still go with it (an artifact creature…)
  const outTypes = TYPES.filter(([t]) => (!types.length || ['Creature', 'Artifact', 'Enchantment'].includes(t)) && none(fit, c => c.types.includes(t))).map(([, n]) => n);
  if (outTypes.length && outTypes.length < TYPES.length) k.not.push(outTypes.join(', '));
  if (none(fit, c => c.supertypes.includes('Legendary'))) k.not.push('legendary');
  for (const a of s.answers) if (a.answer === 'no' && NOT[a.question]) k.not.push(NOT[a.question].replace(/^not /, ''));
  return k;
}

const FRAME = { W: '#e8dfc0', U: '#3a78b8', B: '#3b3431', R: '#c64a33', G: '#367f4f', gold: '#c9a646', none: '#a4abb3', unknown: '#6f7583' };
function frameStyle(k) {
  if (k.identity !== undefined) return k.identity === '' ? FRAME.none : k.identity.length > 1 ? FRAME.gold : FRAME[k.identity];
  const ins = COLORS.map(([x]) => x).filter(x => k.colors[x] === 'in');
  if (!ins.length) return FRAME.unknown;
  if (ins.length === 1) return `linear-gradient(135deg, ${FRAME[ins[0]]} 0 45%, ${FRAME.unknown} 100%)`;
  return `linear-gradient(135deg, ${ins.map(x => FRAME[x]).join(', ')})`;
}
const RARITY = { common: '#222', uncommon: '#9fb3c4', rare: '#d6b04a', mythic: '#e0662c', special: '#8b5fbf', bonus: '#8b5fbf', 'rare+': 'linear-gradient(135deg,#d6b04a,#e0662c)', 'common/uncommon': 'linear-gradient(135deg,#222,#9fb3c4)' };
const val = (x, cls = '') => x == null ? `<span class="mk-q${cls}">?</span>` : `<span class="mk-k${cls}">${esc(x)}</span>`;

// The card itself: an original shape (no Wizards frame art). Known facts in dark ink, the rest "?".
export function knowsCard(k) {
  if (!k) return '';
  const pips = COLORS.map(([x, n]) => `<i class="mk-pip mk-${x} mk-${k.colors[x] === '?' ? 'unk' : k.colors[x]}" title="${n}: ${k.colors[x] === 'in' ? 'yes' : k.colors[x] === 'out' ? 'no' : 'not known'}"></i>`).join('');
  const text = [k.keywords.length ? `<b>${esc(k.keywords.join(', '))}</b>` : '', ...k.facts.map(esc)].filter(Boolean).join('<br>');
  return `<div class="mk" style="--frame:${frameStyle(k)}">
    <div class="mk-bar"><span class="mk-name">${k.name ? `<span class="mk-k">${esc(k.name)}</span>` : k.letter ? `<span class="mk-k">${esc(k.letter)}</span>` : '<span class="mk-q">?</span>'}</span><span class="mk-mv" title="mana value">${val(k.mv)}</span></div>
    <div class="mk-art"><div class="mk-pips">${pips}</div><div class="mk-fit"><b>${k.fit.toLocaleString('en-US')}</b> of ${k.pool.toLocaleString('en-US')}<br>still fit</div></div>
    <div class="mk-bar mk-type"><span>${val(k.typeLine)}</span><i class="mk-gem" style="background:${k.rarity ? RARITY[k.rarity] : 'transparent'}" title="rarity when first printed: ${esc(k.rarity ?? 'not known')}"></i></div>
    <div class="mk-text">${text || '<span class="mk-q">no keywords known</span>'}
      ${k.not.length ? `<div class="mk-not">not: ${esc(k.not.join(' · '))}</div>` : ''}</div>
    <div class="mk-foot"><span title="first printed">${val(k.rarity, ' mk-small')} ${val(k.era, ' mk-small')}</span>${k.pt ? `<span class="mk-pt">${val(k.pt[0])}/${val(k.pt[1])}</span>` : ''}</div>
  </div>`;
}

const shortlist = list => list.map(x => `<span class="chip" style="font-size:11px;padding:0 6px">${esc(x)}</span>`).join('');

// Above each AI lane: its card of what it knows, and the shortlist once it's short.
export function laneView({ data, s, turn }) {
  const st = turn?.state;
  if (!st || !s) return '';
  return `<div class="mk-wrap">${knowsCard(knows(data, s))}</div>
    ${st.shortlist ? `<div class="mk-short">${shortlist(st.shortlist)}</div>` : ''}`;
}

// Once a lane is done, its card turns into the real one: found (the final guess) or missed.
export function laneEnd({ data, s }) {
  const r = s?.results?.at(-1);
  if (!r) return '';
  const c = cardFor(data, r.secret, s.custom ? { card: s.custom } : null);
  const img = c ? `<img class="mk-real" src="${esc(imageUrl(c.id))}" alt="${esc(c.name)}">` : '';
  const note = r.solved ? `<b>Found it</b> in ${r.turns} turns` : `<b>Missed</b>: out of turns (counts as ${r.turns})`;
  return `<div class="mk-wrap">${img}</div><div class="mk-end${r.solved ? '' : ' mk-miss'}">${note}</div>`;
}

const answerChip = a => `<span class="chip ${a === 'yes' ? 'yes' : 'no'}">${esc(a)}</span>`;
export function youView({ data, s, turn }) {
  const st = turn.state;
  const answers = s.answers.map(a => `<div>${esc(a.question)} → ${answerChip(a.answer)}</div>`).join('');
  return `<div class="mk-wrap">${knowsCard(knows(data, s))}</div>
    <div class="muted">${st.turns_left} turns left · <b>${st.cards_that_fit.toLocaleString('en-US')}</b> cards still fit</div>
    ${answers || '<div class="muted">No answers yet.</div>'}
    ${st.wrong_guesses ? `<div class="muted">Not: ${st.wrong_guesses.map(esc).join(', ')}</div>` : ''}
    ${st.shortlist ? `<div style="margin-top:4px">Shortlist: ${shortlist(st.shortlist)}</div>` : ''}`;
}

export function stepHtml(e) {
  const out = /Out of turns/.test(e.note) ? ` <span class="no">${esc(e.note.slice(e.note.indexOf('Out of turns')))}</span>` : '';
  let body;
  if (e.move?.startsWith(GUESS)) {
    const hit = /Yes!/.test(e.note);
    body = `Guess <b>${esc(e.move.slice(GUESS.length))}</b> → <span class="chip ${hit ? 'yes' : 'no'}">${hit ? esc(e.note.replace(/^.*\? /, '')) : 'no'}</span>${out}`;
  } else if (e.move && e.note?.startsWith(e.move)) {
    body = `${esc(e.move)} → ${answerChip(e.note.slice(e.move.length).trim())}${out}`;
  } else {
    body = (e.move ? esc(e.move) : '') + (out || ` ${esc(e.note)}`);
  }
  const probs = e.probs ? `<div class="probs">${e.probs.map(([k, p]) => `${esc(k)} ${(p * 100).toFixed(0)}%`).join(' · ')}</div>` : '';
  return `<span class="n">${e.n}</span> ${body}${e.why ? `<div class="why">${esc(e.why)}</div>` : ''}${probs}`;
}

// Magic 20 Questions look for the race page (games/magic.mjs). Racers see how many cards still
// fit, and the shortlist once 8 or fewer do. The secret cards sit face down above the lanes
// and turn over when the race ends: Scryfall's image, uncropped, with the artist's credit.
import { askText, cleanName, parseCase, GUESS, SHORTLIST } from '../games/magic.mjs';

const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EXAMPLES = ['Sol Ring', 'Counterspell', 'Rhystic Study', 'Cyclonic Rift', 'Dockside Extortionist', 'Llanowar Elves', 'Skullclamp', 'Craterhoof Behemoth', 'Lightning Greaves', 'Dark Ritual'];

// In place of the dropdown: the question every racer answers, the sets, a box to type any
// card, and some example cards, each a button that starts a race.
export function picker({ data }) {
  const ex = EXAMPLES.filter(x => data.byName[x]);
  return `<div class="asked">Every racer is asked: <b>“${esc(askText)}”</b> <span class="muted">Code answers from Scryfall's card data. Racers see only how many cards still fit, until ${SHORTLIST} or fewer do; then they see the shortlist and can guess.</span></div>
    <form class="typeany"><input type="text" maxlength="80" autocomplete="off" aria-label="Type any card"
      placeholder="Type any Magic card: Atraxa, Grand Unifier…"><button>Race</button></form>
    <div class="pickcat"><b>Three cards</b>
      ${Object.keys(data.sets).map(k => `<button class="chip pick rand" data-case="${k}">Set ${k.toUpperCase()}</button>`).join('')}
      <button class="chip pick rand" data-case="random">3 random</button></div>
    <div class="pickcat"><b>Or one card</b>
      ${ex.map(x => `<button class="chip pick" data-case="one:${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
}
export const typedCase = text => `type:${text}`;

// The secret cards' names, in order (a typed card that isn't in the pool comes from extra.card).
function secrets(data, caseId, extra) {
  const { kind, arg } = parseCase(caseId);
  if (kind === 'type') return [extra?.card?.name ?? data.cards.find(c => c.name.toLowerCase() === cleanName(arg)?.toLowerCase())?.name].filter(Boolean);
  return kind === 'one' ? [arg] : kind === 'set' ? arg.split('|') : data.sets[kind] ?? [];
}
const cardFor = (data, name, extra) => data.byName[name] ?? (extra?.card?.name === name ? extra.card : null);

// Above the lanes during a race: the secrets, face down.
export function board({ data, caseId, extra }) {
  const n = secrets(data, caseId, extra).length;
  if (!n) return '';
  return `<div class="mtg-row">${Array.from({ length: n }, (_, i) => `<div class="mtg-card"><div class="mtg-back"><span>?</span></div><div class="mtg-cap muted">Secret ${i + 1}</div></div>`).join('')}</div>`;
}

// When every lane is done: the secrets turned over. The image is never cropped, and the
// artist is credited, as Scryfall and Wizards ask.
export function finale({ data, caseId, extra }) {
  const cards = secrets(data, caseId, extra).map(x => cardFor(data, x, extra)).filter(Boolean);
  if (!cards.length) return '';
  return `<div class="mtg-row">${cards.map((c, i) => `<figure class="mtg-card">
      <a href="https://scryfall.com/search?q=${encodeURIComponent(`!"${c.name}"`)}" target="_blank" rel="noopener"><img src="${esc(c.image)}" alt="${esc(c.name)}" loading="lazy"></a>
      <figcaption class="mtg-cap"><b>${i + 1}. ${esc(c.name)}</b><br><span class="muted">Illustrated by ${esc(c.artist)}</span></figcaption></figure>`).join('')}</div>
    <div class="muted mtg-credit">Card images and data from <a href="https://scryfall.com" target="_blank" rel="noopener">Scryfall</a>. Magic: The Gathering is © Wizards of the Coast; this page isn't made or endorsed by them.</div>`;
}

const answerChip = a => `<span class="chip ${a === 'yes' ? 'yes' : 'no'}">${esc(a)}</span>`;
const shortlist = list => list.map(x => `<span class="chip" style="font-size:11px;padding:0 6px">${esc(x)}</span>`).join('');

// Above each AI lane: what it knows right now, the count and (once it's short) the shortlist.
export function laneView({ turn }) {
  const st = turn?.state;
  if (!st) return '';
  return `<div class="muted" style="font-size:12px;margin-bottom:2px">${st.cards_that_fit} card${st.cards_that_fit === 1 ? '' : 's'} still fit${st.shortlist ? ':' : ''}</div>
    ${st.shortlist ? `<div>${shortlist(st.shortlist)}</div>` : ''}`;
}

export function youView({ s, turn }) {
  const st = turn.state;
  const answers = s.answers.map(a => `<div>${esc(a.question)} → ${answerChip(a.answer)}</div>`).join('');
  return `<div class="muted">Card ${s.r + 1} of ${s.secrets.length} · ${st.turns_left} turns left · <b>${st.cards_that_fit}</b> cards still fit</div>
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

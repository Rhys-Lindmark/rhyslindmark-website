// 20 Questions look for the race page (games/twenty.mjs): one secret noun, found by walking
// down WordNet's noun tree. Above the lanes the audience sees the secret and its true path
// (the racers never do). Each lane draws the tree as it has explored it: one row per level,
// fanning out from the kind it said yes to, with the kind it picked lit, the ones it crossed
// off struck, the ones it never asked about dimmed; under the kind it's in now hang the live
// options. At the end the noun is revealed with its WordNet gloss.
import { askText, parseCase, secretInfo, treeFor, optionsAt, MAX_TURNS } from '../games/twenty.mjs';

const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// In place of the dropdown: the question every racer answers, one button per secret noun,
// Random, and a box to type any noun.
export function picker({ data }) {
  return `<div class="asked">Every racer is asked: <b>“${esc(askText)}”</b> <span class="muted">The options are the kinds of thing WordNet lists under where you are. Code answers yes (go in) or no (cross it off) from the tree. Nobody sees a list of nouns.</span></div>
    <form class="typeany"><input type="text" maxlength="40" autocomplete="off" aria-label="Type any noun"
      placeholder="Type any noun: a hedgehog, a bat, an air fryer…"><button>Race</button></form>
    <div class="pickcat"><b>Or pick a secret</b>
      ${data.picks.map(x => `<button class="chip pick" data-case="one:${esc(x)}">${esc(x)}</button>`).join('')}
      <button class="chip pick rand" data-case="random">Random</button></div>`;
}
export const typedCase = text => `type:${text}`;

// The true path as a row of linked nodes, the secret last.
const trail = path => `<ol class="tw-trail">${path.map((p, i) =>
  `<li class="${i === path.length - 1 ? 'tw-end' : ''}"><i></i><span>${esc(p)}</span></li>`).join('')}</ol>`;

// Under the secret, for a typed noun: the sense WordNet gave it (and buttons for its other
// senses), or where Jev placed it.
function typedNote(info, call) {
  if (info.via === 'jev') {
    const how = call?.placed ? ` (${call.steps} requests, ${call.ms} ms, $${call.cost.toFixed(5)}${call.replayed ? ', recorded' : ''})` : '';
    return `<div class="tw-board">WordNet doesn't have <b>${esc(info.name)}</b>, so Jev placed it${esc(how)}. Every racer hears answers from that spot.</div>`;
  }
  const others = (info.senses ?? []).map((g, i) => i + 1 === info.sense ? '' :
    `<button class="chip pick" data-case="type:${esc(info.name)}#${i + 1}" title="${esc(g)}">${i + 1}. ${esc(g.slice(0, 50))}</button>`).join('');
  return `<div class="tw-board muted">WordNet sense ${info.sense} of ${info.senses?.length ?? 1}${others ? `. Meant another one? ${others}` : ''}</div>`;
}

// Above the lanes, for the whole race: the secret, its gloss and its true path down the tree,
// so the audience can watch each lane close in. If You are racing it starts blurred.
export function board({ data, caseId, extra, call }) {
  const info = secretInfo(data, caseId, extra);
  if (!info) return '';
  const typed = parseCase(caseId).kind === 'type' && extra?.noun;
  const you = typeof document !== 'undefined' && !!document.getElementById('lane-you');
  return `<div class="tw-top${you ? ' tw-spoil' : ''}">
    <div class="tw-top-h"><span class="muted">The secret</span> <b class="tw-secret">${esc(info.name)}</b>
      <span class="muted">· the racers can't see it</span>${you ? ' <label class="tw-peek muted"><input type="checkbox"> You are racing: show it</label>' : ''}</div>
    <div class="tw-hide">${trail(info.path)}<div class="muted tw-gloss">${esc(info.gloss)}</div></div>
    ${typed ? typedNote(info, call) : ''}</div>`;
}

// When every lane is done: the noun, its gloss and where it sits in the tree.
export function finale({ data, caseId, extra }) {
  const info = secretInfo(data, caseId, extra);
  if (!info) return '';
  return `<div class="tw-reveal"><div class="tw-noun">${esc(info.name)}</div>
    <div>${esc(info.gloss)}</div>
    ${trail(info.path)}
    <div class="muted tw-credit">${info.via === 'jev' ? 'Placed by Jev; the tree is' : 'From'} <a href="https://wordnet.princeton.edu" target="_blank" rel="noopener">Princeton WordNet 3.1</a>.</div></div>`;
}

// ---------- the explored tree ----------

const CUSTOM = -2; // games/twenty.mjs: the typed noun's leaf
const optsAt = (t, at) => optionsAt(t, { at, ruled: [] });
const isGuess = (t, o) => o.self || !optsAt(t, o.node).some(x => !x.self);
const baseName = n => n.replace(/ \(.*$/, '');
const short = n => (n = baseName(n)).length > 24 ? n.slice(0, 23) + '…' : n; // a row label that fits the lane

// Every level the lane has been through, rebuilt from its state alone: the options there, the
// one it said yes to (or code stepped into), and the ones it crossed off. The last row is where
// it is now. This replays games/twenty.mjs's apply() over s.log, including its free steps.
function explore(t, s) {
  const rows = [];
  const row = i => (rows[i] ??= { opts: optsAt(t, i ? s.path[i - 1] : 0), out: new Set(), pick: -1 });
  const find = (r, q) => { // the same name can come twice (a duplicate loses its gloss once the other is out)
    const open = r.opts.filter(o => !r.out.has(o.name));
    return open.find(o => o.name === q) ?? open.find(o => baseName(o.name) === baseName(q));
  };
  let L = 0;
  row(0);
  const settle = () => { // one kind left after a no (or under a yes): code steps in
    while (L < s.path.length) {
      const r = row(L), left = r.opts.filter(o => !r.out.has(o.name));
      if (left.length !== 1 || isGuess(t, left[0]) || left[0].node !== s.path[L]) return;
      r.pick = r.opts.indexOf(left[0]); row(++L);
    }
  };
  for (const e of s.log) {
    if (L >= s.path.length && e.a === 'yes') break;
    const r = row(L);
    if (e.a === 'yes') { r.pick = r.opts.findIndex(o => !o.self && o.node === s.path[L]); row(++L); }
    else { const o = find(r, e.q); if (o) r.out.add(o.name); }
    settle();
  }
  for (let i = 0; i < s.path.length; i++) { const r = row(i); if (r.pick < 0) r.pick = r.opts.findIndex(o => !o.self && o.node === s.path[i]); }
  const cur = row(s.path.length);
  cur.out = new Set(cur.opts.filter(o => s.ruled.includes(o.self ? 'self' : o.node)).map(o => o.name));
  return rows.slice(0, s.path.length + 1);
}

// How many levels the secret is down: the rows a perfect player passes through, counting the
// "<noun> itself" row when the secret has kinds under it. Display only; never in a racer's state.
function trueLevels(t, s) {
  const sec = s.custom ? (s.custom.node ?? CUSTOM) : s.secret;
  let d = sec === CUSTOM ? 1 : 0;
  for (let x = sec === CUSTOM ? s.custom.parent : sec; x > 0; x = t.nodes[x][1]) d++;
  return { sec, n: d + (sec !== CUSTOM && optsAt(t, sec).some(o => !o.self) ? 1 : 0) };
}

const X = (n, j) => +(5 + (j + 0.5) * 90 / n).toFixed(2); // a node's x, in % of the lane
const at = (x, y, inner) => `<svg x="${x}%" y="${y}" overflow="visible">${inner}</svg>`;
const cross = r => `<path class="tw-x" d="M${-r} ${-r}L${r} ${r}M${r} ${-r}L${-r} ${r}"/>`;

// The picture. who: 'lane' (an AI lane: shows how far down the true path it is) or 'you'.
function tree(data, s, who) {
  const t = treeFor(data, s);
  const rows = explore(t, s);
  const d = s.path.length;
  const step = d > 6 ? 21 : 26, top = 9;
  const y = i => top + step * (i + 1);
  const fresh = s.log.length > 0 && !s.ruled.length && d > 0; // a yes (or a free step) just landed
  const lastOut = s.ruled.at(-1);
  let lines = '', dots = '', labels = '';
  let px = 50, py = top;
  for (let i = 0; i < d; i++) {
    const r = rows[i], n = r.opts.length, newest = fresh && i === d - 1;
    let g = '';
    r.opts.forEach((o, j) => {
      const x = X(n, j), picked = j === r.pick, out = r.out.has(o.name);
      lines += `<line class="tw-fan${picked ? ' on' : ''}${picked && newest ? ' tw-draw' : ''}" x1="${px}%" y1="${py}" x2="${x}%" y2="${y(i)}"${picked ? ' pathLength="1"' : ''}/>`;
      const tip = `<title>${esc(o.name)}${picked ? ': yes' : out ? ': no' : ''}</title>`;
      g += at(x, y(i), picked ? `<circle class="tw-pick" r="5">${tip}</circle>` : out ? `<g>${cross(3)}<circle r="5" fill="transparent">${tip}</circle></g>` : `<circle class="tw-dim" r="2.6">${tip}</circle>`);
    });
    dots += `<g class="tw-row${newest ? ' tw-new' : ''}">${g}</g>`;
    const pk = r.opts[r.pick];
    if (pk) {
      const x = X(n, r.pick), left = x <= 50;
      labels += at(x, y(i), `<text class="tw-lab${i === d - 1 ? ' here' : ''}${newest ? ' tw-new' : ''}" x="${left ? 9 : -9}" dy="0.35em" text-anchor="${left ? 'start' : 'end'}">${esc(short(pk.name))}</text>`);
      px = x; py = y(i);
    }
  }
  // where it is now, and the stem down to the live options
  const bus = Math.min(px, 42), h = py + 16;
  const stem = `<line class="tw-stem" x1="${px}%" y1="${py}" x2="${px}%" y2="${py + 9}"/>` +
    (bus !== px ? `<line class="tw-stem" x1="${px}%" y1="${py + 9}" x2="${bus}%" y2="${py + 9}"/>` : '') +
    `<line class="tw-stem" x1="${bus}%" y1="${py + 9}" x2="${bus}%" y2="${h}"/>`;
  const root = at(50, top, `<circle class="${d ? 'tw-root' : 'tw-pick'}" r="${d ? 3 : 4.5}"/><text class="tw-lab tw-rootlab" x="8" dy="0.35em">something</text>`);
  const here = at(px, py, `<circle class="tw-here" r="9"/>`);
  const svg = `<svg class="tw-svg" width="100%" height="${h}" role="img" aria-label="Path so far: ${esc(['something', ...rows.slice(0, d).map(r => r.opts[r.pick]?.name)].join(', '))}">${lines}${stem}${dots}${root}${here}${labels}</svg>`;

  // the live options, hanging from where it is
  const cur = rows[d], res = s.result;
  const { sec, n } = trueLevels(t, s);
  const items = cur.opts.map(o => {
    const won = res?.solved && o.node === sec && isGuess(t, o);
    const out = cur.out.has(o.name);
    const gone = out && lastOut !== undefined && (o.self ? lastOut === 'self' : o.node === lastOut) && !res;
    return `<li class="tw-o${out ? ' out' : ''}${won ? ' won' : ''}${gone ? ' gone' : ''}" title="${esc(o.name)}"><i class="tw-m"></i><span>${esc(o.name)}</span></li>`;
  }).join('');
  const list = `<ul class="tw-live${fresh || !s.log.length ? ' tw-new' : ''}" style="margin-left:${bus}%">${items}</ul>`;

  // how far down the true path (AI lanes only: You don't get to see how deep the secret is)
  const crossed = [...rows.slice(0, d).map(r => r.out.size), cur.out.size].reduce((a, b) => a + b, 0);
  let cap;
  if (res) cap = res.solved ? `<b>Found it</b> in ${res.turns} turns` : `<span class="no">Out of turns</span>`;
  else cap = `${who === 'you' ? `${MAX_TURNS - s.turns} turns left · ` : ''}${cur.opts.length - cur.out.size} options here`;
  cap += crossed ? ` · ${crossed} crossed off` : '';
  const done = res?.solved ? n : Math.min(d, n);
  const pips = who === 'you' ? '' : `<span class="tw-pips" title="${done} of ${n} levels down the secret's path">${Array.from({ length: n }, (_, i) =>
    `<i class="${i < done ? 'on' : i === done && !res ? 'next' : ''}"></i>`).join('')}<small>${done}/${n}</small></span>`;
  return `<div class="tw-tree">${svg}${list}<div class="tw-cap">${pips}<span>${cap}</span></div></div>`;
}

// Above each AI lane: its tree, before every move.
export function laneView({ data, s, turn }) {
  return turn && s ? tree(data, s, 'lane') : '';
}
// After the last move (app.js calls this once a lane is done, You included): the tree with
// the guess that won.
export function laneEnd({ data, s, you }) {
  return s ? tree(data, s, you ? 'you' : 'lane') : '';
}

export function youView({ data, s }) {
  return tree(data, s, 'you');
}

export function stepHtml(e) {
  const m = String(e.note ?? '').match(/^(.*\?) (yes|no|Yes! \(\d+ turns\))(.*)$/);
  let body;
  if (m) {
    const hit = m[2].startsWith('Yes!');
    body = `${esc(m[1])} <span class="chip ${m[2] === 'no' ? 'no' : 'yes'}">${esc(hit ? m[2] : m[2])}</span>${m[3] ? `<span class="muted">${esc(m[3])}</span>` : ''}`;
  } else body = esc(e.note);
  const probs = e.probs ? `<div class="probs">${e.probs.map(([k, p]) => `${esc(k)} ${(p * 100).toFixed(0)}%`).join(' · ')}</div>` : '';
  return `<span class="n">${e.n}</span> ${body}${e.why ? `<div class="why">${esc(e.why)}</div>` : ''}${probs}`;
}

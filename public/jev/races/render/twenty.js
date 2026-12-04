// 20 Questions look for the race page (games/twenty.mjs): one secret noun, found by walking
// down WordNet's noun tree. Each lane shows its path as breadcrumbs and the options it has
// crossed off where it stands. At the end the noun is revealed with its WordNet gloss.
import { askText, parseCase, secretInfo } from '../games/twenty.mjs';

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

// Above the lanes, for a typed noun: the sense WordNet gave it (and buttons for its other
// senses), or where Jev placed it.
export function board({ data, caseId, extra, call }) {
  const { kind } = parseCase(caseId);
  if (kind !== 'type' || !extra?.noun) return '';
  const info = secretInfo(data, caseId, extra);
  if (info.via === 'jev') {
    const how = call?.placed ? ` (${call.steps} requests, ${call.ms} ms, $${call.cost.toFixed(5)}${call.replayed ? ', recorded' : ''})` : '';
    return `<div class="tw-board">WordNet doesn't have <b>${esc(info.name)}</b>, so Jev placed it${esc(how)}: <span class="tw-path">${info.path.map(esc).join(' › ')}</span>. Every racer hears answers from that spot.</div>`;
  }
  const others = (info.senses ?? []).map((g, i) => i + 1 === info.sense ? '' :
    `<button class="chip pick" data-case="type:${esc(info.name)}#${i + 1}" title="${esc(g)}">${i + 1}. ${esc(g.slice(0, 50))}</button>`).join('');
  return `<div class="tw-board"><b>${esc(info.name)}</b>: ${esc(info.gloss)} <span class="muted">(WordNet sense ${info.sense} of ${info.senses?.length ?? 1})</span>
    ${others ? `<div class="muted" style="margin-top:4px">Meant another one? ${others}</div>` : ''}</div>`;
}

// When every lane is done: the noun, its gloss and where it sits in the tree.
export function finale({ data, caseId, extra }) {
  const info = secretInfo(data, caseId, extra);
  if (!info) return '';
  return `<div class="tw-reveal"><div class="tw-noun">${esc(info.name)}</div>
    <div>${esc(info.gloss)}</div>
    <div class="tw-path muted">${info.path.map(esc).join(' › ')}</div>
    <div class="muted tw-credit">${info.via === 'jev' ? 'Placed by Jev; the tree is' : 'From'} <a href="https://wordnet.princeton.edu" target="_blank" rel="noopener">Princeton WordNet 3.1</a>.</div></div>`;
}

const crumbs = st => `<div class="tw-path">${esc(st.path)}</div>`;
const ruled = st => st.ruled_out_here ? `<div>${st.ruled_out_here.map(x => `<span class="chip tw-out">${esc(x)}</span>`).join('')}</div>` : '';

// Above each AI lane: where it is, and what it has crossed off here.
export function laneView({ turn }) {
  const st = turn?.state;
  return st ? `<div style="font-size:12px">${crumbs(st)}${ruled(st)}</div>` : '';
}

export function youView({ turn }) {
  const st = turn.state;
  return `<div class="muted">${st.turns_left} turns left</div>${crumbs(st)}${ruled(st)}`;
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

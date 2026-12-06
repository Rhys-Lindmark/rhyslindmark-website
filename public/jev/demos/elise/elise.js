// EliseAI demo. Each tour line -> one Jev call (/api/jev/customers, demo 'elise')
// with three moment Nouls plus one Noul per preference not yet captured.
// Code: problem 3 (track preferences) and problem 4 (join lines into moments).
import { YES, band, $, el, pct, callJev, showApi, errorLine, createFlow, loadSketch } from '../kit/kit.js?v=kit-2';

const LABELS = { objection: 'Objection', positive: 'Positive', issue: 'Property issue' };
const PREFS = { budget: 'Budget', move_in: 'Move-in date', pets: 'Pets', parking: 'Parking', bedrooms: 'Bedrooms' };
const TOURS = {
  maple: [
    [0, 'agent', 'lobby', 'Welcome in, so this is the lobby, the mail room is just to the left'],
    [8, 'renter', 'lobby', 'oh nice it is way brighter than the photos'],
    [15, 'renter', 'lobby', 'we are hoping to stay under twenty four hundred a month'],
    [24, 'agent', 'elevator', 'totally, the two bedrooms start at twenty two fifty'],
    [33, 'renter', 'unit 4B', 'wow I love these big windows'],
    [40, 'renter', 'unit 4B', 'wait is that a crack in the ceiling up there'],
    [46, 'agent', 'unit 4B', 'good eye, I will put in a ticket with maintenance'],
    [52, 'renter', 'kitchen', 'and the dishwasher door does not really close'],
    [60, 'renter', 'kitchen', 'honestly the kitchen feels kind of small for the two of us'],
    [68, 'renter', 'kitchen', 'we have a golden retriever is that okay'],
    [75, 'agent', 'kitchen', 'dogs are welcome, there is a one time pet fee of five hundred'],
    [82, 'renter', 'bedroom', 'sorry what, I cannot hear over the drilling'],
    [88, 'renter', 'bedroom', 'five hundred seems steep on top of the rent'],
    [96, 'renter', 'bedroom', 'we would want to move in around March first'],
    [104, 'renter', 'balcony', 'okay this balcony is amazing'],
    [111, 'renter', 'garage', 'and do we get a parking spot with this'],
    [118, 'renter', 'garage', 'we both drive so we would really need two'],
  ],
  loft: [
    [0, 'agent', 'entry', 'So this is the studio, everything you need on one floor'],
    [7, 'renter', 'entry', 'it smells a little like paint in here'],
    [14, 'agent', 'entry', 'yes we just refreshed it last week'],
    [20, 'renter', 'main room', 'it is just me so a studio is all I need'],
    [28, 'renter', 'main room', 'the ceilings are so high, I love that'],
    [35, 'renter', 'main room', 'is the street noise always this loud though'],
    [42, 'agent', 'main room', 'the windows are double paned, it is quieter with them shut'],
    [49, 'renter', 'bathroom', 'the faucet is dripping and there is a stain on the tub'],
    [57, 'renter', 'bathroom', 'my max is about eighteen fifty'],
    [64, 'agent', 'bathroom', 'this one is seventeen ninety with water included'],
    [71, 'renter', 'closet', 'the closet is tiny, I am not sure my stuff fits'],
    [78, 'renter', 'closet', 'my lease ends in January so ideally then'],
    [85, 'renter', 'roof', 'no pets, and I bike everywhere so no car'],
    [93, 'renter', 'roof', 'this roof deck is great for summer'],
  ],
};

const flow = createFlow($('fl-svg'), $('fl-log'), { page: 'Tour app', pageSub: 'live transcript', jevSub: 'moments + open prefs', decide: 'moments()', action: 'Tour report', actionSub: 'moments + preferences' });
const showError = errorLine($('error'));
let lines = [];        // [{t, speaker, room, text, p: {label: p}, prefsAsked: [..], captured: [..]}]
let captured = {};     // pref -> line index
let asked = 0, naive = 0, extractCalls = 0, maxGap = 1, playing = false, stopFlag = false;

// ---- Problem 3: track preferences -------------------------------------------
const openPrefs = () => Object.keys(PREFS).filter(k => captured[k] === undefined);
function capture(i, p, open) {
  const got = open.filter(k => (p[`pref_${k}`] ?? 0) >= YES);
  for (const k of got) captured[k] = i;
  if (got.length) extractCalls++;
  return got;
}

// ---- Problem 4: per-line answers -> moments ---------------------------------
function tourMoments(utts, gap) {
  const out = [];
  for (const label of Object.keys(LABELS)) {
    let run = null, misses = 0;
    for (const u of utts) {
      if ((u.p[label] ?? 0) >= YES) { if (!run) run = { label, start: u.t, end: u.t, lines: [] }; run.end = u.t; run.lines.push(u); misses = 0; }
      else if (run && ++misses > gap) { out.push(run); run = null; misses = 0; }
    }
    if (run) out.push(run);
  }
  return out.sort((a, b) => a.start - b.start || a.label.localeCompare(b.label));
}

// ---- One line, one call -----------------------------------------------------
async function sendLine(t, speaker, room, text) {
  const open = speaker === 'renter' ? openPrefs() : [];
  const earlier = lines.slice(-3).map(l => `${l.speaker}: ${l.text}`);
  flow.sent(text, 3 + open.length);
  try {
    const data = await callJev({ demo: 'elise', now: text, speaker, room, earlier: earlier.length ? earlier : undefined, open });
    showError('');
    asked += 3 + open.length; naive += 3 + Object.keys(PREFS).length;
    const i = lines.length;
    const line = { t, speaker, room, text, p: data.answers, open, got: [] };
    lines.push(line);
    line.got = capture(i, data.answers, open);
    const tags = Object.keys(LABELS).filter(k => data.answers[k] >= YES);
    const fire = tags.length > 0 || line.got.length > 0;
    const summary = Object.keys(LABELS).map(k => `${k.slice(0, 3)} ${data.answers[k].toFixed(2)}`).join(' ');
    const decision = [...tags.map(k => LABELS[k]), ...line.got.map(k => `${PREFS[k]} ✓`)].join(', ') || 'nothing to note';
    flow.answered({ label: `${speaker}: ${text}`, summary, decision, fire, b: fire ? 'yes' : band(Math.max(...Object.keys(LABELS).map(k => data.answers[k]))), ms: data.elapsed_ms, rtt: data.rtt, action: decision });
    showApi($('req'), $('res'), data);
    render();
  } catch (e) {
    flow.failed(e.message); showError(e.message);
    throw e;
  }
}

async function play() {
  if (playing) return;
  playing = true; stopFlag = false; $('play').disabled = true; $('stop').disabled = false;
  clear();
  try {
    for (const [t, speaker, room, text] of TOURS[$('tour').value]) {
      if (stopFlag) break;
      await sendLine(t, speaker, room, text);
      await new Promise(r => setTimeout(r, 450));
    }
  } catch { /* shown already */ }
  playing = false; $('play').disabled = false; $('stop').disabled = true;
}

// ---- Render -------------------------------------------------------------------
function render() {
  const ol = $('transcript');
  ol.replaceChildren(...(lines.length ? lines.map((l, i) => {
    const li = el('li', 'k-row');
    const body = el('span');
    body.append(el('span', 'k-p', `${String(l.t).padStart(3, ' ')}s `), el('strong', '', `${l.speaker}: `), document.createTextNode(l.text));
    const tags = el('span');
    for (const k of Object.keys(LABELS)) if (l.p[k] >= YES) tags.append(el('span', 'k-tag yes', LABELS[k]), document.createTextNode(' '));
    for (const k of l.got) tags.append(el('span', 'k-tag on', `${PREFS[k]} ✓`), document.createTextNode(' '));
    li.append(body, tags, el('span', 'k-sub', `${l.room} · asked ${3 + l.open.length} questions · ` + Object.keys(LABELS).map(k => `${k} ${pct(l.p[k])}`).join(' · ')));
    return li;
  }) : [el('li', 'k-empty', 'Press “Play the tour”.')]));
  ol.scrollTop = ol.scrollHeight;

  $('prefs').replaceChildren(...Object.entries(PREFS).map(([k, name]) => {
    const li = el('li', 'k-row');
    const i = captured[k];
    li.append(el('span', '', name), el('span', `k-tag ${i !== undefined ? 'on' : ''}`, i !== undefined ? 'captured' : 'still asking'));
    if (i !== undefined) li.append(el('span', 'k-sub', `line at ${lines[i].t}s: “${lines[i].text}” (${pct(lines[i].p[`pref_${k}`])})`));
    return li;
  }));
  $('pref-note').textContent = lines.length ? `${asked} questions asked vs ${naive} asking everything · ${extractCalls} extraction call${extractCalls === 1 ? '' : 's'}` : '';

  const moments = tourMoments(lines, maxGap);
  $('moments').replaceChildren(...(moments.length ? moments.map(m => {
    const li = el('li', 'k-row');
    li.append(el('span', '', `${LABELS[m.label]} · ${m.start}s${m.end !== m.start ? `–${m.end}s` : ''}`), el('span', 'k-tag yes', `${m.lines.length} line${m.lines.length === 1 ? '' : 's'}`), el('span', 'k-sub', m.lines.map(u => `“${u.text}”`).join(' · ')));
    return li;
  }) : [el('li', 'k-empty', 'None yet.')]));
  chart(moments);
}

function chart(moments) {
  const svg = $('chart'), NS = 'http://www.w3.org/2000/svg';
  const W = 1000, rowH = 34, left = 120, H = Object.keys(LABELS).length * rowH + 30;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.replaceChildren();
  const add = (tag, a, text) => { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); if (text !== undefined) n.textContent = text; svg.append(n); return n; };
  const maxT = Math.max(120, ...lines.map(l => l.t));
  const x = t => left + (t / maxT) * (W - left - 20);
  Object.keys(LABELS).forEach((label, r) => {
    const y = 10 + r * rowH + rowH / 2;
    add('text', { x: 0, y: y + 4, class: 'k-p' }, LABELS[label]).setAttribute('fill', 'var(--ink)');
    add('line', { x1: left, x2: W - 20, y1: y, y2: y, stroke: 'var(--jev-silver)' });
    for (const m of moments.filter(m => m.label === label)) add('rect', { x: x(m.start) - 8, y: y - 11, width: Math.max(16, x(m.end) - x(m.start) + 16), height: 22, rx: 11, fill: 'var(--jev-signal-soft)', stroke: 'var(--jev-signal)' });
    for (const l of lines) {
      const p = l.p[label] ?? 0, b = band(p);
      add('circle', { cx: x(l.t), cy: y, r: 3 + p * 5, fill: b === 'yes' ? 'var(--jev-signal)' : b === 'unsure' ? '#8f8f8f' : 'var(--jev-ash)' }).append(Object.assign(document.createElementNS(NS, 'title'), { textContent: `${l.t}s ${label}: ${p.toFixed(2)} — ${l.text}` }));
    }
  });
  for (let t = 0; t <= maxT; t += 30) add('text', { x: x(t), y: H - 4, 'text-anchor': 'middle', fill: 'var(--steel)', 'font-size': 11 }, `${t}s`);
}

function clear() {
  lines = []; captured = {}; asked = naive = extractCalls = 0;
  flow.reset(); render();
}

$('play').addEventListener('click', play);
$('stop').addEventListener('click', () => { stopFlag = true; });
$('clear').addEventListener('click', () => { if (!playing) clear(); });
$('gap').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  maxGap = Number(b.dataset.n);
  for (const x of $('gap').querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b));
  render();
});
async function sendTyped() {
  const text = $('line').value.trim();
  if (!text || playing) return;
  $('line').value = '';
  const t = lines.length ? lines[lines.length - 1].t + 7 : 0;
  try { await sendLine(t, $('speaker').value, 'tour', text); } catch { /* shown */ }
}
$('send').addEventListener('click', sendTyped);
$('line').addEventListener('keydown', e => { if (e.key === 'Enter') sendTyped(); });
render();
loadSketch($('sketch'), '/jev/demos/elise/system.excalidraw').catch(e => { $('sketch').textContent = e.message; });

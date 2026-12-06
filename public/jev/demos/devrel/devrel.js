// DevRel demo. Calibration: one Jev call per labeled message (/api/jev/customers,
// demo 'calib'), then problem 11 in code. Request review: problem 12 in code, plus
// jev-lint (/api/jev demo 'lint') per question, plus sending the request for real
// (/api/jev demo 'p2j_try', the same path jev-lint's checker uses).
import { YES, band, $, el, pct, callJev, showApi, errorLine, createFlow, loadSketch, pool } from '../kit/kit.js?v=kit-2';

// [message, refund, angry, bug] — the customer's own labels.
const ITEMS = [
  ['I was charged twice for March. Please refund one of the charges.', 1, 0, 0],
  ['This is the third time the export has crashed today. I am done. Cancel and refund me.', 1, 1, 1],
  ['How do I add a teammate to my workspace?', 0, 0, 0],
  ['The dashboard shows a blank page since this morning\'s update.', 0, 0, 1],
  ['Love the new design! Quick question, is there a dark mode?', 0, 0, 0],
  ['I want my money back. The product does not do what your sales rep promised.', 1, 1, 0],
  ['Can you send me an invoice with our VAT number on it?', 0, 0, 0],
  ['Your app logged me out mid-presentation in front of a client. Unacceptable.', 0, 1, 1],
  ['We are downgrading to the free plan next month. Will we lose our data?', 0, 0, 0],
  ['Clicking "Save" does nothing on Safari. Works fine on Chrome.', 0, 0, 1],
  ['Is it possible to get a partial credit for the outage last week?', 1, 0, 0],
  ['Honestly I am pretty frustrated, I have emailed four times with no reply.', 0, 1, 0],
  ['The CSV import puts every row\'s date one day off.', 0, 0, 1],
  ['Please cancel my subscription. No refund needed, just stop billing me.', 0, 0, 0],
  ['WHY is the search returning results from other accounts?? This is a security issue.', 0, 1, 1],
  ['Thanks for the quick fix yesterday, everything works now.', 0, 0, 0],
  ['I forgot to cancel the trial and got charged $240. Can I get that reversed?', 1, 0, 0],
  ['Notifications arrive hours late on Android.', 0, 0, 1],
  ['What does the Enterprise plan include over Pro?', 0, 0, 0],
  ['Fine, whatever, I will figure it out myself.', 0, 1, 0],
  ['Our charge went up 30% with no notice. Explain or refund the difference.', 1, 1, 0],
  ['Two-factor codes are rejected as invalid even when typed right away.', 0, 0, 1],
  ['Could you extend our trial by a week? We are still evaluating.', 0, 0, 0],
  ['The PDF report cuts off the last column. Not urgent.', 0, 0, 1],
];
const Q_INDEX = { refund: 1, angry: 2, bug: 3 };
const BAD = {
  state: { ticket: 'Hi, I was charged twice for my March invoice and need one of them refunded ASAP. Pretty annoyed.', customer_tier: '', previous_tickets: [] },
  questions: {
    should_refund: { type: 'noul', instructions: 'Should we refund this customer?' },
    urgent_or_angry: { type: 'noul', instructions: 'Is the customer angry or is this urgent?' },
    team: { type: 'choice', instructions: 'Which team should handle this ticket?', criteria: { option_1: 'Billing', option_2: 'Technical support', option_3: 'Sales' } },
  },
};
const GOOD = {
  state: { ticket: 'Hi, I was charged twice for my March invoice and need one of them refunded ASAP. Pretty annoyed.' },
  questions: {
    asks_refund: { type: 'noul', instructions: 'In `ticket`, is the customer asking for money back?' },
    angry: { type: 'noul', instructions: 'In `ticket`, is the customer upset with the company?' },
    urgent: { type: 'noul', instructions: 'Does `ticket` say the customer needs an answer quickly?' },
    team: { type: 'choice', instructions: 'Which team handles what `ticket` is about?', criteria: { billing: 'Charges, invoices, refunds and plans.', technical: 'Bugs, errors and how to use the product.', sales: 'Pricing questions, upgrades and new contracts.' } },
  },
};

const flow = createFlow($('fl-svg'), $('fl-log'), { page: 'DevRel', pageSub: 'customer data', jevSub: 'their questions', decide: 'table · lint', action: 'Reply to customer', actionSub: 'calibration · review' });
const err1 = errorLine($('error1')), err2 = errorLine($('error2'));
let question = 'refund', bins = 5, preds = {};   // preds[question] = [p per item]

// ---- Problem 11 -----------------------------------------------------------------
function calibrationTable(pairs, n) {
  if (!pairs.length) return { rows: [], ece: 0 };
  const b = Array.from({ length: n }, () => []);
  for (const [p, y] of pairs) b[p >= 1 ? n - 1 : Math.floor(p * n)].push([p, y]);
  const rows = b.map((items, i) => items.length ? { lo: i / n, hi: (i + 1) / n, count: items.length, mean: items.reduce((s, x) => s + x[0], 0) / items.length, observed: items.filter(x => x[1]).length / items.length } : null).filter(Boolean);
  const ece = rows.reduce((s, r) => s + (r.count / pairs.length) * Math.abs(r.mean - r.observed), 0);
  return { rows, ece };
}
function renderCalibration() {
  const ps = preds[question];
  const items = $('items');
  items.replaceChildren(...ITEMS.map((it, i) => {
    const li = el('li', 'k-row'), y = it[Q_INDEX[question]], p = ps?.[i];
    li.append(el('span', '', it[0]), el('span', `k-tag ${y ? 'on' : ''}`, y ? 'label: yes' : 'label: no'));
    if (p !== undefined) li.append(el('span', `k-sub k-p ${band(p)}`, `Jev ${p.toFixed(2)}${(p >= YES) === !!y ? '' : p > 0.3 && p < YES ? ' · not sure' : ' · disagrees with the label'}`));
    return li;
  }));
  if (!ps || ps.some(p => p === undefined)) return;
  const pairs = ps.map((p, i) => [p, !!ITEMS[i][Q_INDEX[question]]]);
  const { rows, ece } = calibrationTable(pairs, bins);
  const t = el('table', 'tt');
  const head = el('tr'); for (const h of ['bin', 'count', 'Jev said (avg)', 'label was yes']) head.append(el('th', '', h));
  t.append(head);
  for (const r of rows) { const tr = el('tr'); tr.append(el('td', '', `${r.lo.toFixed(2)}–${r.hi.toFixed(2)}`), el('td', '', String(r.count)), el('td', '', pct(r.mean)), el('td', '', `${pct(r.observed)} (${Math.round(r.observed * r.count)}/${r.count})`)); t.append(tr); }
  $('table').replaceChildren(t);
  $('ece').textContent = `ECE ${ece.toFixed(3)}`;
  const sure = pairs.filter(([p]) => p >= YES || p <= 0.3);
  const right = sure.filter(([p, y]) => (p >= YES) === y).length;
  const v = $('cal-verdict'); v.hidden = false;
  v.className = `k-verdict k-mt${ece < 0.1 ? ' fire' : ''}`;
  v.replaceChildren(el('strong', '', ece < 0.1 ? 'Calibrated enough to trust' : 'Check the cutoff'), el('p', 'note', `When Jev was sure (p ≥ 0.7 or ≤ 0.3), it matched the label ${right} of ${sure.length} times. ${pairs.length === sure.length ? 'None were in the not-sure band.' : `${pairs.length - sure.length} ${pairs.length - sure.length === 1 ? 'was' : 'were'} in the not-sure band: route ${pairs.length - sure.length === 1 ? 'it' : 'those'} to a person or a bigger model.`}`));
  reliability(rows);
}
function reliability(rows) {
  const svg = $('rel'), NS = 'http://www.w3.org/2000/svg', S = 300, P = 34;
  svg.setAttribute('viewBox', `0 0 ${S + P + 10} ${S + P + 10}`); svg.replaceChildren();
  const add = (tag, a, t) => { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); if (t !== undefined) n.textContent = t; svg.append(n); return n; };
  const x = v => P + v * S, y = v => 10 + (1 - v) * S;
  add('rect', { x: P, y: 10, width: S, height: S, fill: 'var(--jev-mist)' });
  for (const v of [0, 0.5, 1]) { add('text', { x: x(v), y: S + 28, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--steel)' }, v.toFixed(1)); add('text', { x: P - 6, y: y(v) + 4, 'text-anchor': 'end', 'font-size': 11, fill: 'var(--steel)' }, v.toFixed(1)); }
  add('line', { x1: x(0), y1: y(0), x2: x(1), y2: y(1), stroke: 'var(--jev-ash)', 'stroke-dasharray': '5 5' });
  add('text', { x: x(0.5), y: S + 42, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--steel)' }, 'Jev said');
  for (const r of rows) {
    add('line', { x1: x(r.mean), y1: y(r.mean), x2: x(r.mean), y2: y(r.observed), stroke: 'var(--jev-alert)', 'stroke-width': 1.5 });
    add('circle', { cx: x(r.mean), cy: y(r.observed), r: 4 + Math.sqrt(r.count) * 3, fill: 'var(--jev-signal)', 'fill-opacity': 0.75, stroke: 'var(--ink)' });
  }
}
async function runCalibration() {
  $('run').disabled = true;
  const q = question;
  preds[q] = new Array(ITEMS.length).fill(undefined);
  let done = 0, failed = 0;
  $('progress').textContent = `0 of ${ITEMS.length}`;
  await pool(ITEMS, 4, async (it, i) => {
    flow.sent(it[0], 1);
    try {
      const data = await callJev({ demo: 'calib', question: q, text: it[0] });
      const p = data.answers[q];
      preds[q][i] = p;
      const y = !!it[Q_INDEX[q]];
      flow.answered({ label: it[0], summary: `${q} ${p.toFixed(2)}`, decision: `label ${y ? 'yes' : 'no'} · ${(p >= YES) === y ? 'agrees' : band(p) === 'unsure' ? 'not sure' : 'disagrees'}`, fire: (p >= YES) === y, b: band(p), ms: data.elapsed_ms, rtt: data.rtt, action: `${++done} of ${ITEMS.length} in the table` });
      if (i === 0 || done === ITEMS.length) showApi($('req'), $('res'), data);
    } catch (e) { failed++; flow.failed(e.message); err1(e.message); }
    $('progress').textContent = `${done} of ${ITEMS.length}${failed ? ` · ${failed} failed (errors are not no’s; they’re left out)` : ''}`;
    if (q === question) renderCalibration();
  });
  if (failed && q === question) {
    // Build the table from the calls that worked.
    const pairs = preds[q].map((p, i) => p === undefined ? null : [p, !!ITEMS[i][Q_INDEX[q]]]).filter(Boolean);
    const { rows, ece } = calibrationTable(pairs, bins);
    reliability(rows); $('ece').textContent = `ECE ${ece.toFixed(3)} on ${pairs.length}`;
  }
  $('run').disabled = false;
}

// ---- Problem 12 -----------------------------------------------------------------
const POSITIONAL = /^([a-z]|\d+|(option|choice)_?\d+|left|right)$/i;
function lintRequest(payload) {
  const out = [];
  if (payload.state && typeof payload.state === 'object' && !Array.isArray(payload.state)) {
    for (const [k, v] of Object.entries(payload.state)) {
      if (v === '' || v === null || (Array.isArray(v) && !v.length) || (v && typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)) out.push(`empty-state-field:${k}`);
    }
  }
  for (const [qid, q] of Object.entries(payload.questions || {})) {
    const ins = String(q.instructions || '');
    if (/^should /i.test(ins.trim())) out.push(`decision-question:${qid}`);
    if (q.type === 'noul' && /\bor\b/i.test(ins)) out.push(`or-in-noul:${qid}`);
    if (q.type === 'choice' && q.criteria && typeof q.criteria === 'object') for (const o of Object.keys(q.criteria)) if (POSITIONAL.test(o)) out.push(`positional-option:${qid}.${o}`);
  }
  return out.sort();
}
const WHY = {
  'empty-state-field': 'An empty field is still a field: Jev can read a blank value as a signal. Leave the key out.',
  'decision-question': 'Asks Jev to decide. Ask what’s true (“is the customer asking for money back?”) and decide in code.',
  'or-in-noul': 'Two judgments in one yes/no. Split it into two Nouls; code can OR them if it wants.',
  'positional-option': 'Option names are sent to the model. “option_1” tells it nothing; name it “billing”.',
};
function parsePayload() {
  try {
    const p = JSON.parse($('payload').value);
    if (!p || typeof p !== 'object' || !p.questions || typeof p.questions !== 'object') throw new Error('The request needs a "questions" object.');
    return p;
  } catch (e) { err2(e instanceof SyntaxError ? `That isn’t valid JSON: ${e.message}` : e.message); return null; }
}
async function review() {
  const p = parsePayload(); if (!p) return;
  err2('');
  const w = lintRequest(p);
  $('warnings').replaceChildren(...(w.length ? w.map(x => { const li = el('li', 'k-row'); li.append(el('code', '', x), el('span', 'k-tag alert', 'fix'), el('span', 'k-sub', WHY[x.split(':')[0]])); return li; }) : [el('li', 'k-empty', 'No mechanical problems found.')]));
  $('review').disabled = true;
  const qs = Object.entries(p.questions);
  $('jevlint').replaceChildren(...qs.map(([qid]) => el('li', 'k-row', `${qid}: asking Jev…`)));
  await pool(qs, 3, async ([qid, q], i) => {
    flow.sent(`lint ${qid}`, 4);
    const t0 = performance.now();
    try {
      const r = await fetch('/api/jev', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ demo: 'lint', question: q }), signal: AbortSignal.timeout(30000) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.needs_human ? 'Log in to /jev to run this demo.' : (data.error || 'Jev could not answer.'));
      const j = data.judgments, flags = Object.entries(j).filter(([, v]) => v >= YES).map(([k]) => k);
      const li = el('li', 'k-row');
      li.append(el('span', '', qid), el('span', `k-tag ${flags.length ? 'alert' : 'on'}`, flags.length ? flags.join(' · ') : 'looks fine'), el('span', 'k-sub k-p', Object.entries(j).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' · ')));
      const sugg = (data.rewrite?.questions || []).map(x => x.q?.instructions).filter(Boolean);
      if (sugg.length) li.append(el('span', 'k-sub', `Suggested rewrite: ${sugg.map(s => `“${s}”`).join(' + ')}`));
      $('jevlint').children[i].replaceWith(li);
      flow.answered({ label: `lint ${qid}`, summary: flags.join(', ') || 'clean', decision: flags.length ? 'flag it' : 'ok', fire: flags.length > 0, b: flags.length ? 'yes' : 'no', ms: data.elapsed_ms ?? Math.round(performance.now() - t0), rtt: Math.round(performance.now() - t0), action: flags.length ? `flag ${qid}` : `${qid} ok` });
      if (data.request) showApi($('req'), $('res'), { request: data.request, response: { judgments: j }, elapsed_ms: data.elapsed_ms });
    } catch (e) {
      $('jevlint').children[i].replaceWith(el('li', 'k-row', `${qid}: ${e.message}`));
      flow.failed(e.message);
    }
  });
  $('review').disabled = false;
}
async function send() {
  const p = parsePayload(); if (!p) return;
  if (!p.state || typeof p.state !== 'object' || Array.isArray(p.state)) return err2('Send it needs "state" to be an object.');
  err2('');
  $('send').disabled = true;
  const n = Object.keys(p.questions).length;
  flow.sent('the whole request', n);
  const t0 = performance.now();
  try {
    const r = await fetch('/api/jev', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ demo: 'p2j_try', questions: p.questions, state: p.state }), signal: AbortSignal.timeout(45000) });
    const data = await r.json();
    if (!r.ok) throw new Error(data.needs_human ? 'Log in to /jev to run this demo.' : (data.error || 'Jev could not answer. Check the question ids (lowercase, underscores) and types.'));
    const rtt = Math.round(performance.now() - t0);
    $('answers').replaceChildren(...Object.entries(data.answers).map(([qid, a]) => {
      const li = el('li', 'k-row');
      if (a.noul !== undefined) { li.append(el('span', '', qid), el('span', `k-tag ${band(a.noul)}`, `${a.noul.toFixed(2)} · ${band(a.noul) === 'unsure' ? 'not sure' : band(a.noul)}`)); }
      else { const top = Object.entries(a.probabilities || {}).sort((x, y) => y[1] - x[1]); li.append(el('span', '', qid), el('span', `k-tag ${top[0]?.[1] >= YES ? 'yes' : 'unsure'}`, a.choice ?? a.score ?? '?'), el('span', 'k-sub k-p', top.map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' · '))); }
      return li;
    }));
    $('send-note').textContent = `${n} questions, one call, ${data.elapsed_ms} ms`;
    flow.answered({ label: 'the whole request', summary: `${n} answers`, decision: 'show the customer', fire: true, b: 'yes', ms: data.elapsed_ms, rtt, action: 'answers back' });
    showApi($('req'), $('res'), { request: { model: data.model, state: p.state, questions: p.questions }, response: { model: data.model, answers: data.answers }, elapsed_ms: data.elapsed_ms });
  } catch (e) { flow.failed(e.message); err2(e.message); }
  $('send').disabled = false;
}

// ---- Wire up --------------------------------------------------------------------
const setPayload = (obj, btn) => { $('payload').value = JSON.stringify(obj, null, 2); for (const b of [$('bad'), $('good')]) b.classList.toggle('active', b === btn); };
$('bad').addEventListener('click', () => setPayload(BAD, $('bad')));
$('good').addEventListener('click', () => setPayload(GOOD, $('good')));
setPayload(BAD, $('bad'));
$('review').addEventListener('click', review);
$('send').addEventListener('click', send);
$('run').addEventListener('click', runCalibration);
$('question').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  for (const x of $('question').querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b));
  question = b.dataset.q; renderCalibration();
  if (!preds[question]) { $('table').replaceChildren(el('span', 'k-empty', 'Run Jev to build the table.')); $('ece').textContent = ''; $('cal-verdict').hidden = true; $('rel').replaceChildren(); }
});
$('bins').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  for (const x of $('bins').querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b));
  bins = Number(b.dataset.n); renderCalibration();
});
renderCalibration();
loadSketch($('sketch'), '/jev/demos/devrel/system.excalidraw').catch(e => { $('sketch').textContent = e.message; });

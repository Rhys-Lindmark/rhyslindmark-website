// Pattern 1: ask follow-up questions in the same request.
// Anti-pattern: the gates in one request, then the open gates' follow-ups in a
// second (state sent again). Pattern: all four in one request, and code reads a
// follow-up only if its gate is open. Both go to /api/jev/customers, demo 'followup'.
import { $, el, callJev, showApi, errorLine } from '../../kit/kit.js?v=kit-2';
import { side, drawScore, bar, fmt } from '../patterns.js?v=pt-4';

const GATE = 0.5;
const INVOICE = {
  id: 'INV-2041', terms: 'Net 30, due Nov 20',
  lines: [
    { item: 'Strategy workshop, 2 days', amount: '$6,400' },
    { item: 'Onsite support, Oct 14', amount: '$1,600' },
    { item: 'Onsite support, Oct 28', amount: '$1,600' },
    { item: 'Travel and lodging', amount: '$1,180' },
    { item: 'Final report and slides', amount: '$2,200' },
  ],
};
const DOCS = { w9: 'W-9', receipt: 'receipt', timesheet: 'timesheet', purchase_order: 'purchase order' };
const PRESETS = [
  ['Disputes a charge', "Hi, quick one on INV-2041. Your team cancelled the second onsite visit and we did it as a call instead, so that day shouldn't be on here. Everything else matches. We'll pay as soon as that's fixed. Dana"],
  ['Wants a document', 'Hi! Invoice looks right to us. Before AP can release payment they need your W-9 on file. Can you send it over? Thanks, Dana'],
  ['Both', "Two things on INV-2041: the travel line looks high, we agreed travel was capped at $800. And our AP team needs the timesheet for the onsite days before they'll pay. Dana"],
  ['Neither', 'Got it, thanks. Paid today by ACH. Great working with you all on this. Dana'],
];
const DESC = {
  dispute: 'Does `email` dispute a charge on `invoice`?',
  which_line: 'Which line of `invoice` does `email` dispute?',
  wants_document: 'Does `email` ask for a W-9, receipt, timesheet, or purchase order?',
  which_document: 'Which document does `email` ask for?',
};

const err = { anti: errorLine($('error-anti')), pat: errorLine($('error-pat')) };
const runs = { anti: null, pat: null };
const base = () => ({ demo: 'followup', invoice_id: INVOICE.id, terms: INVOICE.terms, lines: INVOICE.lines, email: $('email').value });

function drawInvoice(hit) {
  $('inv-head').textContent = `state.invoice · ${INVOICE.id} · ${INVOICE.terms}`;
  $('invoice').replaceChildren(...INVOICE.lines.map((l, i) => {
    const id = `L${i + 1}`, on = id === hit;
    const li = el('li', 'pt-row');
    li.style.gridTemplateColumns = '34px minmax(0,1fr) 80px';
    const cells = [el('span', '', id), el('span', '', l.item), el('span', 'pt-num', l.amount)];
    for (const c of cells) { if (on) c.classList.add('pt-mark'); else c.style.color = 'var(--steel)'; }
    li.append(...cells);
    return li;
  }));
}

function drawPresets(active) {
  $('presets').replaceChildren(...PRESETS.map(([label, text], i) => {
    const b = el('button', `chip${i === active ? ' on' : ''}`, label);
    b.type = 'button';
    b.onclick = () => { $('email').value = text; drawPresets(i); reset(); };
    return b;
  }));
}

// One answer row. A follow-up nobody asked (anti) or nobody read (pattern) is greyed.
function row(id, a, used, doText) {
  const isChoice = id.startsWith('which_');
  const li = el('li', `pt-row${isChoice ? ' follow' : ''}${used ? '' : ' unused'}`);
  const n = el('span', 'pt-name');
  n.append(el('b', '', id), el('i', '', isChoice ? 'Choice' : 'Noul'), el('small', '', DESC[id]));
  if (a === undefined) { li.append(n, el('span', 'pt-pick', ''), el('span', ''), el('span', 'pt-num', ''), el('span', 'pt-do', doText)); return li; }
  const p = isChoice ? a.probabilities[a.choice] : a;
  const pick = isChoice ? (DOCS[a.choice] || a.choice) : '';
  li.append(n, el('span', 'pt-pick', pick), bar(p, isChoice && used ? 'pink' : ''), el('span', 'pt-num', fmt(p)), el('span', 'pt-do', doText));
  return li;
}

function decide(a) {
  const parts = [];
  if (a.dispute > GATE) parts.push(`credit ${a.which_line.choice}`);
  if (a.wants_document > GATE) parts.push(`attach ${DOCS[a.which_document.choice] || a.which_document.choice}`);
  return parts.join(' + ') || 'ready to pay';
}

function rows(a, asked) {
  const open = { which_line: a.dispute > GATE, which_document: a.wants_document > GATE };
  const out = [];
  for (const [gate, follow, verb] of [['dispute', 'which_line', 'credit'], ['wants_document', 'which_document', 'attach']]) {
    out.push(row(gate, a[gate], true, open[follow] ? '→ use ↓' : '→ ignore ↓'));
    const got = a[follow];
    const label = got && open[follow] ? `→ ${verb} ${DOCS[got.choice] || got.choice}` : asked[follow] ? 'unused' : 'not asked';
    out.push(row(follow, got, !!(got && open[follow]), label));
  }
  return out;
}

async function runAnti() {
  err.anti(''); $('run-anti').disabled = true; $('status-anti').textContent = 'request 1…';
  try {
    const s = side();
    const d1 = s.add(await callJev({ ...base(), ask: ['dispute', 'wants_document'] }));
    const need = [d1.answers.dispute > GATE && 'which_line', d1.answers.wants_document > GATE && 'which_document'].filter(Boolean);
    let d2 = null;
    if (need.length) { $('status-anti').textContent = 'request 2…'; d2 = s.add(await callJev({ ...base(), ask: need })); }
    s.done();
    const a = { ...d1.answers, ...(d2?.answers || {}) };
    const asked = Object.fromEntries(need.map(k => [k, true]));
    $('anti').replaceChildren(
      el('li', 'pt-group', `request 1 · state sent · ${d1.rtt} ms`),
      row('dispute', a.dispute, true, a.dispute > GATE ? '→ ask next' : '→ stop'),
      row('wants_document', a.wants_document, true, a.wants_document > GATE ? '→ ask next' : '→ stop'),
      el('li', 'pt-group', d2 ? `request 2 · state sent again · ${d2.rtt} ms` : 'request 2 · not needed, no gate opened'),
      ...(d2 ? need.map(k => row(k, a[k], true, `→ ${k === 'which_line' ? 'credit' : 'attach'} ${DOCS[a[k].choice] || a[k].choice}`)) : []),
    );
    showApi($('req'), $('res'), d2 || d1);
    runs.anti = { s, decision: decide(a) };
  } catch (e) { err.anti(e.message); }
  finally { $('run-anti').disabled = false; $('status-anti').textContent = ''; score(); }
}

async function runPat() {
  err.pat(''); $('run-pat').disabled = true; $('status-pat').textContent = 'asking…';
  try {
    const s = side();
    const d = s.add(await callJev(base()));
    s.done();
    const a = d.answers;
    $('pat').replaceChildren(el('li', 'pt-group', `one request · state sent once · ${d.rtt} ms`), ...rows(a, { which_line: true, which_document: true }));
    drawInvoice(a.dispute > GATE ? a.which_line.choice : null);
    showApi($('req'), $('res'), d);
    runs.pat = { s, decision: decide(a) };
  } catch (e) { err.pat(e.message); }
  finally { $('run-pat').disabled = false; $('status-pat').textContent = ''; score(); }
}

function score() {
  const { anti, pat } = runs;
  const same = anti && pat ? (anti.decision === pat.decision ? 'same' : 'differs') : '';
  drawScore($('score'), anti?.s, pat?.s, [['decision', anti?.decision, pat?.decision, v => v, { better: null, delta: same }]]);
  let v = '';
  if (anti && pat) {
    v = anti.s.calls === 1
      ? 'No gate opened, so the anti-pattern stopped after one request and sent fewer tokens: here the pattern paid for follow-ups nobody read. Pick an email that opens a gate and it flips.'
      : `The anti-pattern waited on two round trips and sent the email and invoice twice. One request got the ${same === 'same' ? 'same' : 'a different'} decision.`;
  }
  $('verdict').textContent = v;
}

function reset() {
  runs.anti = runs.pat = null;
  $('anti').replaceChildren(el('li', 'pt-empty', 'Not run yet.'));
  $('pat').replaceChildren(el('li', 'pt-empty', 'Not run yet.'));
  drawInvoice(null); score();
}

$('email').value = PRESETS[0][1];
drawPresets(0);
$('email').oninput = () => { drawPresets(-1); reset(); };
$('run-anti').onclick = runAnti;
$('run-pat').onclick = runPat;
$('run-both').onclick = async () => { await runAnti(); await runPat(); };
reset();

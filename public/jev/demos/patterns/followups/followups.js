// Pattern 1: ask follow-up questions in the same request.
// One call to /api/jev/customers (demo 'followup') asks two gates and their two
// follow-up Choices. Code reads each follow-up only if its gate is open.
import { $, el, callJev, showApi, errorLine } from '../../kit/kit.js?v=kit-2';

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

const showError = errorLine($('error'));
const money = s => Number(s.replace(/[^0-9.]/g, ''));
let highlighted = null;

function drawInvoice() {
  $('inv-head').textContent = `state.invoice · ${INVOICE.id} · ${INVOICE.terms}`;
  $('invoice').replaceChildren(...INVOICE.lines.map((l, i) => {
    const id = `L${i + 1}`;
    const li = el('li', 'pt-row');
    li.style.gridTemplateColumns = '34px minmax(0,1fr) 80px';
    const hit = id === highlighted;
    const n = el('span', hit ? 'pt-mark' : '', id), t = el('span', hit ? 'pt-mark' : '', l.item), a = el('span', 'pt-num' + (hit ? ' pt-mark' : ''), l.amount);
    if (!hit) for (const x of [n, t, a]) x.style.color = 'var(--steel)';
    li.append(n, t, a);
    return li;
  }));
}

function drawPresets(active) {
  $('presets').replaceChildren(...PRESETS.map(([label, text], i) => {
    const b = el('button', `chip${i === active ? ' on' : ''}`, label);
    b.type = 'button';
    b.onclick = () => { $('email').value = text; drawPresets(i); };
    return b;
  }));
}

const fmt = p => p >= 0.995 ? '1.00' : p.toFixed(2).replace(/^0/, '');
function row({ name, type, desc, follow, pick, p, pink, used, doText }) {
  const li = el('li', `pt-row${follow ? ' follow' : ''}${used ? '' : ' unused'}`);
  const n = el('span', 'pt-name');
  n.append(el('b', '', name), el('i', '', type), el('small', '', desc));
  const bar = el('span', 'pt-bar'), fill = el('i', pink && used ? 'pink' : '');
  fill.style.width = `${Math.round(p * 100)}%`;
  bar.append(fill);
  li.append(n, el('span', 'pt-pick', pick || ''), bar, el('span', 'pt-num', fmt(p)), el('span', 'pt-do', doText));
  return li;
}

function render(data) {
  const a = data.answers;
  const disputed = a.dispute > GATE, wants = a.wants_document > GATE;
  const top = c => c.probabilities[c.choice];
  const line = a.which_line.choice, doc = a.which_document.choice;
  highlighted = disputed ? line : null;
  drawInvoice();
  $('answers').replaceChildren(
    row({ name: 'dispute', type: 'Noul', desc: 'Does `email` dispute a charge on `invoice`?', p: a.dispute, used: true, doText: disputed ? '→ use ↓' : '→ ignore ↓' }),
    row({ name: 'which_line', type: 'Choice', desc: 'Which line of `invoice` does `email` dispute?', follow: true, pick: line, p: top(a.which_line), pink: true, used: disputed, doText: disputed ? `→ credit ${line}` : 'unused' }),
    row({ name: 'wants_document', type: 'Noul', desc: 'Does `email` ask for a W-9, receipt, timesheet, or purchase order?', p: a.wants_document, used: true, doText: wants ? '→ use ↓' : '→ ignore ↓' }),
    row({ name: 'which_document', type: 'Choice', desc: 'Which document does `email` ask for?', follow: true, pick: DOCS[doc] || doc, p: top(a.which_document), pink: true, used: wants, doText: wants ? `→ attach ${DOCS[doc] || doc}` : 'unused' }),
  );
  const parts = [];
  if (disputed) {
    const l = INVOICE.lines[Number(line.slice(1)) - 1];
    parts.push(`Credit ${line}, ${l.item} (${l.amount}), and reissue the invoice for $${(INVOICE.lines.reduce((s, x) => s + money(x.amount), 0) - money(l.amount)).toLocaleString()}.`);
  }
  if (wants) parts.push(`Attach the ${DOCS[doc] || doc} to the reply.`);
  if (!parts.length) parts.push('No dispute and no document asked for: mark it ready to pay. Both follow-up answers came back too, and code never read them.');
  $('verdict').textContent = parts.join(' ');
  const unused = (!disputed) + (!wants);
  const usage = data.response?.usage;
  const tok = usage ? Object.entries(usage).filter(([, v]) => typeof v === 'number').map(([k, v]) => `${k.replace(/_/g, ' ')} <b>${v}</b>`).join(' · ') : '';
  $('stats').innerHTML = `<span><b>1</b> request</span><span><b>4</b> answers</span><span><b>${unused}</b> ignored</span><span>Jev <b>${data.elapsed_ms} ms</b></span>${tok ? `<span>${tok}</span>` : ''}`;
  showApi($('req'), $('res'), data);
}

async function ask() {
  showError('');
  const btn = $('ask');
  btn.disabled = true; $('status').textContent = 'asking…';
  try {
    const data = await callJev({ demo: 'followup', invoice_id: INVOICE.id, terms: INVOICE.terms, lines: INVOICE.lines, email: $('email').value });
    render(data);
    $('status').textContent = '';
  } catch (e) {
    showError(e.message); $('status').textContent = '';
  } finally { btn.disabled = false; }
}

$('email').value = PRESETS[0][1];
drawPresets(0);
drawInvoice();
$('ask').onclick = ask;
$('email').oninput = () => drawPresets(-1);

// Pydantic AI demo. Two Jev calls (/api/jev/customers): 'tools' asks one Noul per
// toolset; 'browser' asks whether the target is visible and which element to click.
// Code: problems 9 (pick_toolsets) and 10 (next_browser_action).
import { YES, NO, band, $, el, pct, callJev, showApi, errorLine, createFlow, loadSketch } from '../kit/kit.js?v=kit-2';

const TOOLSETS = ['calendar', 'email', 'web_search', 'files', 'code', 'payments', 'crm', 'maps'];
const MSGS = [
  ['Reschedule', 'move my 3pm with Priya to Thursday and let her know'],
  ['Refund', 'the customer at Acme says they were charged twice, sort it out and update their account'],
  ['Research', 'what are the best-rated ramen places near the office, and how long to walk there'],
  ['Chit-chat', 'thanks, that was really helpful!'],
];
// The mock shop: everything on the page, top to bottom. The screen shows VIEW at a time.
const PAGE = [
  ['logo', 'link', 'Shop.example home'], ['search', 'textbox', 'Search products'], ['account', 'link', 'Sign in'], ['cart', 'link', 'Cart (2)'],
  ['hero', 'heading', 'Winter sale: 20% off mugs'], ['shop_sale', 'button', 'Shop the sale'],
  ['mug_red', 'text', 'Red enamel mug, $18'], ['add_red', 'button', 'Add red mug to cart'],
  ['mug_blue', 'text', 'Blue ceramic mug, $22'], ['add_blue', 'button', 'Add blue mug to cart'],
  ['kettle', 'text', 'Copper kettle, $64'], ['add_kettle', 'button', 'Add kettle to cart'],
  ['news', 'textbox', 'Email for our newsletter'], ['subscribe', 'button', 'Subscribe'],
  ['returns', 'link', 'Returns and refunds policy'], ['shipping', 'link', 'Shipping information'], ['contact', 'link', 'Contact us'],
];
const VIEW = 6, SCROLL_BY = 4;
const STEPS = ['open the cart', 'add the blue mug to the cart', 'find the return policy', 'log out of my account'];

const flow = createFlow($('fl-svg'), $('fl-log'), { page: 'Agent', pageSub: 'Pydantic AI', jevSub: 'toolsets? · element?', decide: 'decide()', action: 'Tools / browser', actionSub: 'load · click · scroll' });
const err1 = errorLine($('error1')), err2 = errorLine($('error2'));
let maxSets = 3, lastTools = null, margin = 0.2, scroll = 0, step = STEPS[0], running = false;

// ---- Problem 9 ----------------------------------------------------------------
function pickToolsets(answers, max) {
  const byP = (a, b) => answers[b] - answers[a] || a.localeCompare(b);
  const yes = Object.keys(answers).filter(k => answers[k] >= YES).sort(byP);
  const unsure = Object.keys(answers).filter(k => answers[k] > NO && answers[k] < YES).sort(byP);
  const load = [...yes, ...unsure].slice(0, max);
  return { load: load.length ? load : ['general'], sure: unsure.length === 0, yes, unsure };
}
function renderTools() {
  if (!lastTools) return;
  const { answers, ms } = lastTools;
  const r = pickToolsets(answers, maxSets);
  $('toolsets').replaceChildren(...Object.keys(answers).sort((a, b) => answers[b] - answers[a]).map(k => {
    const li = el('li', 'k-row'), p = answers[k];
    li.append(el('span', '', k), el('span', `k-tag ${r.load.includes(k) ? 'on' : band(p)}`, r.load.includes(k) ? 'load' : band(p) === 'unsure' ? 'not sure' : 'skip'));
    const s = el('span', 'k-sub'); s.append(el('span', `k-p ${band(p)}`, `p = ${p.toFixed(2)}`));
    const bar = el('span', 'k-bar'); const f = el('i', band(p)); f.style.width = `${p * 100}%`; bar.append(f);
    li.append(s, bar);
    return li;
  }));
  const out = $('loaded');
  out.className = 'k-verdict fire';
  const unsureIn = r.unsure.filter(k => r.load.includes(k)), cut = [...r.yes, ...r.unsure].filter(k => !r.load.includes(k));
  const notes = [r.sure ? 'Jev was sure about every toolset.' : unsureIn.length ? `Loaded “not sure” ones too: ${unsureIn.join(', ')}.` : '', cut.length ? `Left out by the cap of ${maxSets}: ${cut.join(', ')}.` : '', r.load[0] === 'general' ? 'Nothing needed: answer with the general tools.' : ''].filter(Boolean);
  out.replaceChildren(el('strong', '', r.load.join(' + ')), ...notes.map(n => el('p', 'note', n)));
  speed(ms);
  return r;
}
function speed(ms) {
  const svg = $('speed'), NS = 'http://www.w3.org/2000/svg';
  svg.setAttribute('viewBox', '0 0 500 76'); svg.replaceChildren();
  const add = (tag, a, t) => { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); if (t !== undefined) n.textContent = t; svg.append(n); return n; };
  const x = s => 130 + (s / 5.4) * 340;
  add('text', { x: 0, y: 22, fill: 'var(--ink)', 'font-size': 13 }, 'Jev (this call)');
  add('rect', { x: 130, y: 10, width: Math.max(3, x(ms / 1000) - 130), height: 16, fill: 'var(--jev-signal)' });
  add('text', { x: x(ms / 1000) + 6, y: 23, fill: 'var(--ink)', 'font-size': 12 }, `${(ms / 1000).toFixed(2)} s`);
  add('text', { x: 0, y: 56, fill: 'var(--steel)', 'font-size': 13 }, 'Reasoning model');
  add('rect', { x: x(3.4), y: 44, width: x(5.4) - x(3.4), height: 16, fill: 'var(--jev-ash)' });
  add('rect', { x: 130, y: 50, width: x(3.4) - 130, height: 4, fill: 'var(--jev-silver)' });
  add('text', { x: x(3.4) - 4, y: 74, fill: 'var(--steel)', 'font-size': 11, 'text-anchor': 'end' }, '3.4–5.4 s (Caretta)');
}
async function pick() {
  const message = $('msg').value.trim();
  if (message.length < 3) return err1('Type what the user asked the agent.');
  $('pick').disabled = true;
  flow.sent(message, TOOLSETS.length);
  try {
    const data = await callJev({ demo: 'tools', message });
    err1('');
    lastTools = { answers: Object.fromEntries(TOOLSETS.map(k => [k, data.answers[`needs_${k}`]])), ms: data.elapsed_ms };
    const r = renderTools();
    flow.answered({ label: message, summary: `${r.yes.length} yes · ${r.unsure.length} not sure`, decision: `load ${r.load.join(', ')}`, fire: true, b: r.sure ? 'yes' : 'unsure', ms: data.elapsed_ms, rtt: data.rtt, action: `load ${r.load.join(' + ')}` });
    showApi($('req'), $('res'), data);
  } catch (e) { flow.failed(e.message); err1(e.message); }
  $('pick').disabled = false;
}

// ---- Problem 10 -----------------------------------------------------------------
function nextAction(target, elements, atBottom, m) {
  const ranked = Object.entries(elements).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const [best, second] = ranked;
  if (target >= YES && best && best[1] >= YES && best[1] - (second ? second[1] : 0) >= m) return ['click', best[0]];
  if (target <= NO && !atBottom) return ['scroll', null];
  return ['ask_planner', null];
}
const visible = () => PAGE.slice(scroll, scroll + VIEW);
const atBottom = () => scroll + VIEW >= PAGE.length;
function renderPage(ps = {}, best = null, clicked = null) {
  $('page').replaceChildren(...visible().map(([id, role, text]) => {
    const li = el('li', `py-el ${role}${id === clicked ? ' clicked' : id === best ? ' best' : ''}`);
    li.append(el('span', '', text), el('span', 'py-role', `${role} · ${id}`));
    if (ps[id] !== undefined) li.append(el('span', `k-p ${band(ps[id])}`, ps[id].toFixed(2)));
    return li;
  }), el('li', 'py-more', atBottom() ? 'end of page' : `${PAGE.length - scroll - VIEW} more below ↓`));
  $('scroll-note').textContent = `showing ${scroll + 1}–${Math.min(PAGE.length, scroll + VIEW)} of ${PAGE.length}`;
}
async function runStep() {
  if (running) return;
  running = true; $('go').disabled = true;
  $('trace').replaceChildren();
  try {
    for (let turn = 1; turn <= 6; turn++) {
      const els = visible().map(([id, role, text]) => ({ id, role, text }));
      flow.sent(step, els.length + 1);
      const data = await callJev({ demo: 'browser', step, page: 'shop.example home page', elements: els });
      err2('');
      const target = data.answers.target_on_page;
      const ps = Object.fromEntries(els.map(e => [e.id, data.answers[`el_${e.id}`]]));
      const [action, id] = nextAction(target, ps, atBottom(), margin);
      const ranked = Object.entries(ps).sort((a, b) => b[1] - a[1]);
      renderPage(ps, ranked[0]?.[0], action === 'click' ? id : null);
      const li = el('li', 'k-row');
      const what = action === 'click' ? `click ${id}` : action === 'scroll' ? 'scroll down' : 'ask the planner';
      li.append(el('span', '', `Turn ${turn}: ${what}`), el('span', `k-tag ${action === 'click' ? 'on' : action === 'scroll' ? '' : 'unsure'}`, action.replace('_', ' ')),
        el('span', 'k-sub', `target visible ${pct(target)} · best ${ranked[0][0]} ${pct(ranked[0][1])}${ranked[1] ? ` · runner-up ${ranked[1][0]} ${pct(ranked[1][1])}` : ''}`));
      if (action === 'ask_planner') li.append(el('span', 'k-sub', target > NO && target < YES ? 'Jev isn’t sure the target is here.' : atBottom() && target <= NO ? 'Not on this page, and there’s nowhere left to scroll.' : 'No element is a sure, clear winner.'));
      $('trace').append(li);
      flow.answered({ label: `${step} (turn ${turn})`, summary: `visible ${target.toFixed(2)} · best ${ranked[0][1].toFixed(2)}`, decision: what, fire: action !== 'ask_planner', b: action === 'ask_planner' ? 'unsure' : 'yes', ms: data.elapsed_ms, rtt: data.rtt, action: what });
      showApi($('req'), $('res'), data);
      if (action !== 'scroll') break;
      await new Promise(r => setTimeout(r, 600));
      scroll = Math.min(PAGE.length - VIEW, scroll + SCROLL_BY);
      renderPage();
      await new Promise(r => setTimeout(r, 400));
    }
  } catch (e) { flow.failed(e.message); err2(e.message); }
  running = false; $('go').disabled = false;
}

// ---- Wire up --------------------------------------------------------------------
const seg = (id, set) => $(id).addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  for (const x of $(id).querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b));
  set(Number(b.dataset.n));
});
seg('max', n => { maxSets = n; renderTools(); });
seg('margin', n => { margin = n; });
const chips = (host, items, onPick) => {
  host.append(el('span', 'note', 'Try:'), ...items.map(([label, value], i) => {
    const b = el('button', `chip${i ? '' : ' active'}`, label); b.type = 'button';
    b.addEventListener('click', () => { for (const x of host.querySelectorAll('button')) x.classList.toggle('active', x === b); onPick(value); });
    return b;
  }));
  onPick(items[0][1]);
};
chips($('msgs'), MSGS, v => { $('msg').value = v; });
chips($('steps'), STEPS.map(s => [`“${s}”`, s]), v => { step = v; scroll = 0; renderPage(); $('trace').replaceChildren(el('li', 'k-empty', 'Run the step.')); });
$('pick').addEventListener('click', pick);
$('go').addEventListener('click', runStep);
$('top').addEventListener('click', () => { if (!running) { scroll = 0; renderPage(); } });
loadSketch($('sketch'), '/jev/demos/pydantic/system.excalidraw').catch(e => { $('sketch').textContent = e.message; });

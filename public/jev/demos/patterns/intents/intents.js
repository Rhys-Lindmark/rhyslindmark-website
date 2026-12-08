// Pattern 2: handle multiple intents from one user message.
// Anti-pattern: one call, take the top pick. Pattern: the page runs the loop,
// one call to /api/jev/customers (demo 'intents') per item, adding each pick to
// the cart until Jev picks `done`; with the check on, each call also asks whether
// the order really asked for the previous pick.
import { $, el, callJev, showApi, errorLine } from '../../kit/kit.js?v=kit-2';
import { side, drawScore, bar, fmt } from '../patterns.js?v=pt-4';

const MAX_CALLS = 6, CHECK = 0.5;
const MENU = {
  oat_latte: 'Oat latte', latte: 'Latte', cappuccino: 'Cappuccino', cold_brew: 'Cold brew',
  hot_chocolate: 'Hot chocolate', apple_juice: 'Apple juice', blueberry_muffin: 'Blueberry muffin',
  croissant: 'Croissant', banana_bread: 'Banana bread',
};
const PRESETS = [
  ['Latte, muffin, kid', "an oat latte and a blueberry muffin, plus something for my kid who doesn't drink coffee"],
  ['Off the menu', 'a cold brew and a matcha'],
  ['Breakfast for two', "two of us: I'll have a cappuccino and a croissant, she wants banana bread and an apple juice"],
  ['Just one', 'just a cold brew please'],
];

const err = { anti: errorLine($('error-anti')), pat: errorLine($('error-pat')) };
const runs = { anti: null, pat: null };

function drawPresets(active) {
  $('presets').replaceChildren(...PRESETS.map(([label, text], i) => {
    const b = el('button', `chip${i === active ? ' on' : ''}`, label);
    b.type = 'button';
    b.onclick = () => { $('order').value = text; drawPresets(i); reset(); };
    return b;
  }));
}

function opt(label, p, dim, pink) {
  const r = el('div', `pt-opt${dim ? ' dim' : ''}`);
  r.append(el('span', '', label), bar(p, pink ? 'pink' : ''), el('span', 'pt-num', fmt(p)));
  return r;
}

// One card per call: what was in state, the top options, what code did.
function card(n, cart, lastAdded) {
  const c = el('div', 'pt-call pt-thinking');
  const st = el('div', 'cart');
  if (lastAdded) {
    st.append(el('div', 'lbl', 'state.last_added'));
    const d = el('div'); d.append(el('u', '', MENU[lastAdded])); st.append(d);
  }
  st.append(el('div', 'lbl', 'state.cart'));
  if (cart.length) for (const id of cart) st.append(el('div', '', MENU[id]));
  else { const e = el('div', '', 'empty'); e.style.color = 'var(--pt-dim)'; st.append(e); }
  const opts = el('div', 'pt-opts'); opts.append(el('span', 'lbl', 'asking Jev…'));
  const act = el('div', 'act', '');
  c.append(el('div', '', `call ${n}`), st, opts, act);
  return { c, opts, act };
}
const ranked = next => Object.entries(next.probabilities).sort((a, b) => b[1] - a[1]);

async function runAnti() {
  err.anti(''); $('run-anti').disabled = true;
  const box = $('anti');
  try {
    const order = $('order').value;
    const k = card(1, [], null);
    box.replaceChildren(k.c);
    const s = side();
    const d = s.add(await callJev({ demo: 'intents', order, cart: [] }));
    s.done();
    showApi($('req'), $('res'), d);
    k.c.classList.remove('pt-thinking');
    k.opts.replaceChildren(...ranked(d.answers.next).slice(0, 3).map(([id, p], i) => opt(id, p, i > 0, false)));
    const pick = d.answers.next.choice;
    const cart = pick === 'done' ? [] : [pick];
    k.act.textContent = cart.length ? '→ add, stop' : '→ stop';
    const rest = ranked(d.answers.next).slice(1).filter(([id, p]) => id !== 'done' && p >= 0.05).map(([id]) => MENU[id]);
    if (rest.length) k.act.append(el('small', '', `dropped: ${rest.join(', ')}`));
    runs.anti = { s, cart, flagged: null };
  } catch (e) { err.anti(e.message); box.replaceChildren(el('p', 'pt-empty', 'error (not a no)')); }
  finally { $('run-anti').disabled = false; score(); }
}

async function runPat() {
  err.pat('');
  const order = $('order').value;
  const checkOn = $('check').checked;
  const box = $('pat');
  box.replaceChildren();
  $('run-pat').disabled = true;
  const cart = [];
  let lastAdded = null, flagged = null, n = 0;
  const s = side();
  try {
    while (n < MAX_CALLS) {
      n++;
      if (n > 1) box.append(el('div', 'pt-link'));
      const k = card(n, cart, checkOn ? lastAdded : null);
      box.append(k.c);
      $('status-pat').textContent = `call ${n}…`;
      const d = s.add(await callJev({ demo: 'intents', order, cart, ...(checkOn && lastAdded ? { last_added: lastAdded } : {}) }));
      showApi($('req'), $('res'), d);
      k.c.classList.remove('pt-thinking');
      const next = d.answers.next;
      k.opts.replaceChildren();
      if (checkOn && lastAdded) k.opts.append(opt(`check: ${MENU[lastAdded]}`, d.answers.check_last, false, false));
      if (checkOn && lastAdded && d.answers.check_last < CHECK) {
        k.c.classList.add('white');
        k.act.replaceChildren(el('s', '', MENU[lastAdded]), el('small', '', 'remove, ask the customer'));
        flagged = cart.pop();
        break;
      }
      ranked(next).slice(0, 2).forEach(([id, p], i) => k.opts.append(opt(id, p, i > 0, i === 0 && id === 'done')));
      if (next.choice === 'done') { k.act.textContent = '→ stop'; break; }
      if (cart.includes(next.choice)) { k.act.textContent = '→ stop (already in cart)'; break; }
      k.act.textContent = '→ add';
      cart.push(next.choice); lastAdded = next.choice;
    }
    s.done();
    runs.pat = { s, cart, flagged };
  } catch (e) {
    err.pat(e.message);
    const last = box.lastElementChild;
    if (last?.querySelector) { last.classList.remove('pt-thinking'); last.querySelector('.pt-opts')?.replaceChildren(el('span', 'lbl', 'error (not a no)')); }
  } finally { $('run-pat').disabled = false; $('status-pat').textContent = ''; score(); }
}

function score() {
  const { anti, pat } = runs;
  const names = r => r.cart.length ? r.cart.map(id => MENU[id]).join(', ') : 'empty';
  const caught = r => r.flagged ? `${MENU[r.flagged]} ✕` : 'none';
  drawScore($('score'), anti?.s, pat?.s, [
    ['items in cart', anti?.cart.length, pat?.cart.length, v => String(v), { better: anti && pat && anti.cart.length !== pat.cart.length ? (pat.cart.length > anti.cart.length ? 'pat' : 'anti') : null, delta: anti && pat ? (pat.cart.length === anti.cart.length ? 'same' : `${pat.cart.length - anti.cart.length > 0 ? '+' : ''}${pat.cart.length - anti.cart.length}`) : '' }],
    ['cart', anti && names(anti), pat && names(pat), v => v, { better: null, delta: '' }],
    ['bad pick caught', anti && caught(anti), pat && caught(pat), v => v, { better: pat?.flagged ? 'pat' : null, delta: '' }],
  ]);
  let v = '';
  if (anti && pat) {
    const missed = pat.cart.length - anti.cart.length;
    v = missed > 0
      ? `Classify-once makes 1 call instead of ${pat.s.calls}, and drops ${missed} of the ${pat.cart.length} items. The loop pays one call per item, plus one to hear “done.”`
      : pat.flagged
        ? `Same cart size, but classify-once never notices the order asked for something off the menu. The loop flags ${MENU[pat.flagged].toLowerCase()} as a stand-in and asks the customer.`
        : 'One item, so classify-once is enough here, and cheaper. The loop pays one extra call to hear “done.”';
  }
  $('verdict').textContent = v;
}

function reset() {
  runs.anti = runs.pat = null;
  $('anti').replaceChildren(el('p', 'pt-empty', 'Not run yet.'));
  $('pat').replaceChildren(el('p', 'pt-empty', 'Not run yet.'));
  score();
}

$('order').value = PRESETS[0][1];
drawPresets(0);
$('order').oninput = () => { drawPresets(-1); reset(); };
$('run-anti').onclick = runAnti;
$('run-pat').onclick = runPat;
$('run-both').onclick = async () => { await runAnti(); await runPat(); };
reset();

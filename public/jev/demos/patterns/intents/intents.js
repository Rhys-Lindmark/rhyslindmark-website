// Pattern 2: handle multiple intents from one user message.
// The page runs the loop: one call to /api/jev/customers (demo 'intents') per
// item, adding each pick to the cart, until Jev picks `done`. With the check on,
// each call also asks whether the order really asked for the previous pick.
import { $, el, callJev, showApi, errorLine } from '../../kit/kit.js?v=kit-2';

const MAX_CALLS = 6, CHECK = 0.5;
const MENU = {
  oat_latte: 'Oat latte', latte: 'Latte', cappuccino: 'Cappuccino', cold_brew: 'Cold brew',
  hot_chocolate: 'Hot chocolate', apple_juice: 'Apple juice', blueberry_muffin: 'Blueberry muffin',
  croissant: 'Croissant', banana_bread: 'Banana bread',
};
const PRESETS = [
  ['Latte, muffin, kid', "an oat latte and a blueberry muffin, plus something for my kid who doesn't drink coffee"],
  ['Something off the menu', 'a cold brew and a matcha'],
  ['Breakfast for two', "two of us: I'll have a cappuccino and a croissant, she wants banana bread and an apple juice"],
  ['Just one', 'just a cold brew please'],
];

const showError = errorLine($('error'));
const fmt = p => p >= 0.995 ? '1.00' : p.toFixed(2).replace(/^0/, '');

function drawPresets(active) {
  $('presets').replaceChildren(...PRESETS.map(([label, text], i) => {
    const b = el('button', `chip${i === active ? ' on' : ''}`, label);
    b.type = 'button';
    b.onclick = () => { $('order').value = text; drawPresets(i); };
    return b;
  }));
}

function drawMenu() {
  $('menu').replaceChildren(...[...Object.entries(MENU), ['done', 'no more needed']].map(([id, name]) => {
    const li = el('li', 'pt-row');
    li.style.gridTemplateColumns = '180px minmax(0,1fr)';
    li.append(el('b', '', id), el('span', '', name));
    li.lastChild.style.color = 'var(--steel)';
    return li;
  }));
}

function bar(p, cls = '') {
  const b = el('span', 'pt-bar'), f = el('i', cls);
  f.style.width = `${Math.round(p * 100)}%`;
  b.append(f); return b;
}
function opt(label, p, dim, pink) {
  const r = el('div', `pt-opt${dim ? ' dim' : ''}`);
  r.append(el('span', '', label), bar(p, pink ? 'pink' : ''), el('span', 'pt-num', fmt(p)));
  return r;
}

// One card per call: what was in state, the top two options, what code did.
function card(n, cart, lastAdded) {
  const c = el('div', 'pt-call pt-thinking');
  const st = el('div', 'cart');
  if (lastAdded) {
    st.append(el('div', 'lbl', 'state.last_added'));
    const u = el('u', '', MENU[lastAdded]); const d = el('div'); d.append(u); st.append(d);
  }
  st.append(el('div', 'lbl', 'state.cart'));
  if (cart.length) for (const id of cart) st.append(el('div', '', MENU[id]));
  else { const e = el('div', '', 'empty'); e.style.color = 'var(--pt-dim)'; st.append(e); }
  const opts = el('div', 'pt-opts'); opts.append(el('span', 'lbl', 'asking Jev…'));
  const act = el('div', 'act', '');
  c.append(el('div', '', `call ${n}`), st, opts, act);
  return { c, opts, act };
}

async function run() {
  showError('');
  const order = $('order').value;
  const checkOn = $('check').checked;
  const calls = $('calls');
  calls.replaceChildren();
  $('done').hidden = true;
  $('run').disabled = true;
  const cart = [];
  let lastAdded = null, removed = null, total = 0, n = 0, end = '';
  try {
    while (n < MAX_CALLS) {
      n++;
      if (n > 1) calls.append(el('div', 'pt-link'));
      const k = card(n, cart, checkOn ? lastAdded : null);
      calls.append(k.c);
      $('status').textContent = `call ${n}…`;
      const data = await callJev({ demo: 'intents', order, cart, ...(checkOn && lastAdded ? { last_added: lastAdded } : {}) });
      total += data.elapsed_ms;
      showApi($('req'), $('res'), data);
      k.c.classList.remove('pt-thinking');
      const next = data.answers.next;
      const ranked = Object.entries(next.probabilities).sort((a, b) => b[1] - a[1]);
      const name = id => id === 'done' ? 'done' : id;
      k.opts.replaceChildren();
      const failed = checkOn && lastAdded && data.answers.check_last < CHECK;
      if (checkOn && lastAdded) k.opts.append(opt(`check: ${MENU[lastAdded]}`, data.answers.check_last, false, false));
      if (failed) {
        k.opts.append(opt(`next pick`, 0, true));
        k.opts.lastChild.lastChild.textContent = '';
        k.opts.lastChild.children[1].replaceChildren(el('span', 'lbl', 'not used'));
        k.c.classList.add('white');
        k.act.replaceChildren(el('s', '', MENU[lastAdded]), el('small', '', 'remove, stop'));
        removed = lastAdded; cart.pop();
        end = 'invalid';
        break;
      }
      ranked.slice(0, 2).forEach(([id, p], i) => k.opts.append(opt(name(id), p, i > 0, i === 0 && id === 'done')));
      if (next.choice === 'done') { k.act.textContent = '→ stop'; end = 'done'; break; }
      if (cart.includes(next.choice)) { k.act.textContent = '→ stop (already in cart)'; end = 'repeat'; break; }
      k.act.textContent = '→ add';
      cart.push(next.choice); lastAdded = next.choice;
    }
    if (!end) end = 'cap';
    $('cart').replaceChildren(...cart.map(id => el('span', '', MENU[id])), ...(removed ? [el('span', 'removed', MENU[removed])] : []));
    $('verdict').textContent = {
      done: `Jev picked done on call ${n}: ${cart.length} item${cart.length === 1 ? '' : 's'} in the cart, one per call.`,
      invalid: `The check came back low: the order never asked for a ${MENU[removed].toLowerCase()}; it was only the nearest match to something not on the menu. Code removed it and stops here. Next step: hand the order, the cart and “an item in the order is not on the menu” to an LLM to write the clarifying question.`,
      repeat: 'Jev picked an item already in the cart, so code stopped the loop rather than add it twice.',
      cap: `Code stopped at its cap of ${MAX_CALLS} calls.`,
    }[end];
    $('stats').innerHTML = `<span><b>${n}</b> calls</span><span>Jev <b>${total} ms</b> in all</span>`;
    $('done').hidden = false;
  } catch (e) {
    showError(e.message);
    const last = calls.lastElementChild;
    if (last) { last.classList.remove('pt-thinking'); last.querySelector('.pt-opts').replaceChildren(el('span', 'lbl', 'error (not a no)')); }
  } finally {
    $('run').disabled = false; $('status').textContent = '';
  }
}

$('order').value = PRESETS[0][1];
drawPresets(0);
drawMenu();
$('run').onclick = run;
$('order').oninput = () => drawPresets(-1);

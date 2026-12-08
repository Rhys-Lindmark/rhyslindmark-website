// Pattern 4: batch your questions.
// Part 1 triages the inbox with one /api/jev/customers call per question (demo
// 'batching', ask: [id]); part 2 with one call per email (ask: 'all'). The triage
// code is the same function both times (inbox.js); only `ask` changes. Part 4
// asks 1 to 100 topic Nouls about one email, one call each.
import { $, el, callJev, showApi, errorLine } from '../../kit/kit.js?v=kit-2';
import { INBOX, DOCS, EXTRAS, GATE, triage } from './inbox.js?v=bt-1';

const PRICE_PER_MTOK = 0.042; // jev-1.14.0: $ per million input tokens; output is free
const PER = 100000;           // "per 100k emails"
const SHORT = {
  is_spam: 'spam', is_outage: 'outage', is_billing: 'billing', wants_refund: 'refund', wants_document: 'document',
  which_document: 'which doc', threatens_to_cancel: 'cancel', is_sales_lead: 'sales lead', wants_demo: 'demo',
  is_bug: 'bug', is_feature_request: 'feature', is_frustrated: 'frustrated', has_deadline: 'deadline',
  mentions_competitor: 'competitor', is_praise: 'praise',
};

const errors = { slow: errorLine($('error-slow')), fast: errorLine($('error-fast')), many: errorLine($('error-many')) };
const runs = { slow: null, fast: null };
const lanes = { slow: [], fast: [] };   // per email: { lane, bars: [{ el, start, end }] }
const clock = { slow: null, fast: null };
let busy = false;

const sec = ms => `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`;
const num = n => n == null ? '—' : n.toLocaleString('en-US');
const p2 = p => p >= 0.995 ? '1.00' : p.toFixed(2).replace(/^0/, '');
const tokensOf = d => d.response?.usage?.input_tokens ?? null;
const prob = a => typeof a === 'number' ? a : a.probabilities[a.choice];
const name = from => from.replace(/\s*<.*$/, '');
const hours = ms => { const h = ms / 3600000; return h >= 1 ? `${h.toFixed(1)} h` : `${Math.round(ms / 60000)} min`; };

function lock(on) {
  busy = on;
  for (const id of ['run-slow', 'run-fast', 'run-many']) $(id).disabled = on;
}

// ---- The inbox boards ------------------------------------------------------
function drawBoard(which) {
  lanes[which] = INBOX.map(() => ({ bars: [] }));
  $(`rows-${which}`).replaceChildren(...INBOX.map((m, i) => {
    const li = el('li', 'bt-row');
    const who = el('div', 'bt-email');
    who.append(el('b', '', name(m.from)), el('span', 'bt-subj', m.subject), el('span', 'bt-snip', m.body));
    who.title = `${m.from}\n${m.subject}\n\n${m.body}`;
    const lane = el('div', 'bt-lane');
    const route = el('div', 'bt-route');
    const path = el('div', 'bt-path');
    li.append(who, lane, route, path);
    Object.assign(lanes[which][i], { lane, route, path, li });
    return li;
  }));
}

function scaleFor(which, elapsed) {
  if (which === 'fast' && runs.slow) return Math.max(runs.slow.ms, elapsed);
  return Math.max(4000, elapsed * 1.15);
}

// Positions every bar on a time axis in % of the current scale.
function layout(which, elapsed, done = false) {
  const scale = done && which === 'slow' ? elapsed : scaleFor(which, elapsed);
  for (const row of lanes[which]) {
    row.lane.style.setProperty('--sec', `${(1000 / scale) * 100}%`);
    for (const b of row.bars) {
      const end = b.end ?? elapsed;
      b.el.style.left = `${(b.start / scale) * 100}%`;
      b.el.style.width = `max(3px, ${((end - b.start) / scale) * 100}%)`;
    }
  }
  $(`axis-${which}`).textContent = `time → 0 to ${sec(scale)} · one gridline per second`;
}

function addBar(which, i, start, cls = '') {
  const b = { el: el('i', `bt-bar live ${cls}`), start, end: null };
  lanes[which][i].lane.append(b.el);
  lanes[which][i].bars.push(b);
  return b;
}

// ---- Meters ------------------------------------------------------------------
function meters(which, run, elapsed) {
  const box = (label, value, sub) => { const d = el('div', 'bt-meter'); d.append(el('span', '', label), el('strong', '', value)); if (sub) d.append(el('small', '', sub)); return d; };
  const done = run.done;
  const per = done && run.emails ? PER / run.emails : null;
  $(`meters-${which}`).replaceChildren(
    box('wall-clock', sec(elapsed), done ? `${run.emails} emails` : run.failed ? 'stopped by an error' : 'running…'),
    box('calls to Jev', num(run.calls), `${run.questions} questions answered`),
    box('input tokens', num(run.tokens), run.tokens ? `$${(run.tokens * PRICE_PER_MTOK / 1e6).toFixed(5)} this run` : ''),
    box('per 100k emails', per ? `$${(run.tokens * PRICE_PER_MTOK / 1e6 * per).toFixed(2)}` : '—', per ? `${hours(elapsed * per)} one email at a time` : 'at this rate'),
  );
}

function tick(which, run) {
  const frame = () => {
    if (run.done || run.failed) return;
    const elapsed = performance.now() - run.t0;
    layout(which, elapsed);
    meters(which, run, elapsed);
    clock[which] = requestAnimationFrame(frame);
  };
  cancelAnimationFrame(clock[which]);
  clock[which] = requestAnimationFrame(frame);
}

function setRoute(row, res, extras = []) {
  row.route.replaceChildren(el('b', '', res.route));
  for (const a of res.also || []) row.route.append(el('span', 'bt-also', `+ ${a}`));
  for (const x of extras) row.route.append(el('span', 'bt-extra', x));
}

// ---- Part 1: one question per call -------------------------------------------
async function runSlow() {
  if (busy) return;
  lock(true); errors.slow('');
  drawBoard('slow');
  const run = { t0: performance.now(), calls: 0, questions: 0, tokens: 0, routes: [], emails: 0 };
  tick('slow', run);
  try {
    for (const [i, email] of INBOX.entries()) {
      const row = lanes.slow[i];
      row.li.classList.add('active');
      $('status-slow').textContent = `email ${i + 1} of ${INBOX.length}…`;
      const res = await triage(async id => {
        const bar = addBar('slow', i, performance.now() - run.t0);
        const chip = el('span', 'bt-q pending', `${SHORT[id]}?`);
        row.path.append(chip);
        const d = await callJev({ demo: 'batching', email, ask: [id] });
        bar.end = performance.now() - run.t0; bar.el.classList.remove('live');
        bar.el.title = `${id} · ${d.rtt} ms round trip · Jev ${d.elapsed_ms} ms`;
        run.calls++; run.questions++; run.tokens += tokensOf(d) ?? 0;
        const a = d.answers[id];
        const yes = typeof a === 'number' ? a > GATE : true;
        chip.className = `bt-q${yes ? ' yes' : ''}`;
        chip.textContent = typeof a === 'number' ? `${SHORT[id]}? ${yes ? 'yes' : 'no'}` : `${SHORT[id]}? ${DOCS[a.choice]}`;
        chip.title = `${id}: ${typeof a === 'number' ? p2(a) : `${a.choice} ${p2(prob(a))}`} · ${d.rtt} ms`;
        return a;
      });
      row.li.classList.remove('active'); row.li.classList.add('done');
      setRoute(row, res);
      run.routes.push(res); run.emails++;
    }
    run.ms = performance.now() - run.t0; run.done = true;
    runs.slow = run;
    layout('slow', run.ms, true); meters('slow', run, run.ms);
    $('status-slow').textContent = `${run.calls} calls, one after another.`;
    // Re-scale part 2 to this axis if it already ran.
    if (runs.fast) layout('fast', runs.fast.ms, true);
    diff();
  } catch (e) {
    run.failed = true; errors.slow(e.message); $('status-slow').textContent = ''; meters('slow', run, performance.now() - run.t0);
  } finally { lock(false); }
}

// ---- Part 2: every question in one call per email -------------------------------
function cells(row, d, read) {
  const wrap = el('span', 'bt-cells');
  for (const [id, a] of Object.entries(d.answers)) {
    const c = el('span', `bt-cell${read.has(id) ? ' read' : ''}`);
    c.style.setProperty('--p', prob(a).toFixed(2));
    c.title = `${id}: ${typeof a === 'number' ? p2(a) : `${a.choice} ${p2(prob(a))}`}${read.has(id) ? ' · read by the tree' : ' · not needed'}`;
    wrap.append(c);
  }
  row.path.replaceChildren(wrap, el('span', 'bt-count', `${Object.keys(d.answers).length} answers · 1 call · ${d.rtt} ms`));
}

async function runFast() {
  if (busy) return;
  lock(true); errors.fast('');
  drawBoard('fast');
  const run = { t0: performance.now(), calls: 0, questions: 0, tokens: 0, routes: [], emails: 0 };
  tick('fast', run);
  try {
    for (const [i, email] of INBOX.entries()) {
      const row = lanes.fast[i];
      row.li.classList.add('active');
      $('status-fast').textContent = `email ${i + 1} of ${INBOX.length}…`;
      const bar = addBar('fast', i, performance.now() - run.t0, 'pink');
      const d = await callJev({ demo: 'batching', email, ask: 'all' });
      bar.end = performance.now() - run.t0; bar.el.classList.remove('live');
      bar.el.title = `all ${Object.keys(d.answers).length} questions · ${d.rtt} ms round trip · Jev ${d.elapsed_ms} ms`;
      run.calls++; run.questions += Object.keys(d.answers).length; run.tokens += tokensOf(d) ?? 0;
      const read = new Set();
      const res = await triage(async id => { read.add(id); return d.answers[id]; });
      cells(row, d, read);
      row.li.classList.remove('active'); row.li.classList.add('done');
      setRoute(row, res, Object.entries(EXTRAS).filter(([k]) => d.answers[k] > GATE).map(([, label]) => label));
      run.routes.push(res); run.emails++;
      showApi($('req'), $('res'), d);
    }
    run.ms = performance.now() - run.t0; run.done = true;
    runs.fast = run;
    layout('fast', run.ms, true); meters('fast', run, run.ms);
    $('status-fast').textContent = `${run.calls} calls, ${run.questions} answers.`;
    diff();
  } catch (e) {
    run.failed = true; errors.fast(e.message); $('status-fast').textContent = ''; meters('fast', run, performance.now() - run.t0);
  } finally { lock(false); }
}

// ---- Part 3: the difference ---------------------------------------------------
function diff() {
  const s = runs.slow, f = runs.fast;
  const cost = r => r.tokens * PRICE_PER_MTOK / 1e6 * (PER / r.emails);
  const rows = [
    ['wall-clock', r => r.ms, sec],
    ['calls to Jev', r => r.calls, num],
    ['questions answered', r => r.questions, num],
    ['input tokens', r => r.tokens, num],
    ['$ per 100k emails', cost, v => `$${v.toFixed(2)}`],
    ['time per 100k emails', r => r.ms * PER / r.emails, hours],
  ];
  $('diff').replaceChildren(...rows.map(([label, get, fmt], row) => {
    const a = s ? get(s) : null, b = f ? get(f) : null;
    const max = Math.max(a ?? 0, b ?? 0) || 1;
    const line = el('div', 'bt-drow');
    const side = (v, cls, who) => {
      const d = el('div', `bt-dside ${cls}`);
      const bar = el('span', 'pt-bar'), fill = el('i', cls === 'fast' ? 'pink' : '');
      fill.style.width = v == null ? '0' : `${Math.max(1, (v / max) * 100)}%`;
      bar.append(fill);
      if (!row) d.append(el('small', '', who));
      d.append(bar, el('span', 'pt-num', v == null ? 'run it' : fmt(v)));
      return d;
    };
    line.append(el('span', 'bt-dlabel', label), side(a, 'slow', 'one question per call'), side(b, 'fast', 'one call per email'));
    return line;
  }));
  if (!s || !f) { $('verdict').textContent = ''; return; }
  const same = s.routes.every((r, i) => r.route === f.routes[i].route && (r.also || []).join() === (f.routes[i].also || []).join());
  const diffs = INBOX.filter((_, i) => s.routes[i].route !== f.routes[i].route).map(m => `“${m.subject}”`);
  $('verdict').textContent = `${same ? 'Same routing for all 8 emails.' : `Routing differed on ${diffs.join(', ') || 'a follow-up action'}: a Noul near the 0.5 gate can land on either side between calls.`} `
    + `Batched was ${(s.ms / f.ms).toFixed(1)}× faster and sent ${(s.tokens / f.tokens).toFixed(1)}× fewer tokens, `
    + `while answering ${(f.questions / s.questions).toFixed(1)}× as many questions (${f.questions} against ${s.questions}).`;
}

// ---- Part 4: 1 to 100 questions in one call --------------------------------------
const STEPS = [1, 10, 25, 50, 100];
async function runMany() {
  if (busy) return;
  lock(true); errors.many(''); $('verdict-many').textContent = '';
  const out = [];
  const draw = () => {
    const max = Math.max(400, ...out.map(o => o.rtt));
    $('many').replaceChildren(...STEPS.map((n, i) => {
      const o = out[i];
      const li = el('li', `bt-mrow${o ? '' : ' pending'}`);
      const bar = el('span', 'pt-bar'), fill = el('i', 'pink');
      fill.style.width = o ? `${(o.rtt / max) * 100}%` : '0';
      bar.append(fill);
      li.append(
        el('span', 'bt-n', `${n} question${n === 1 ? '' : 's'}`), bar,
        el('span', 'pt-num', o ? `${o.rtt} ms` : i === out.length ? 'asking…' : ''),
        el('span', 'pt-num dim', o ? `Jev ${o.ms} ms` : ''),
        el('span', 'pt-num', o?.tokens ? `${num(o.tokens)} tok` : ''),
        el('span', 'pt-num dim', o?.tokens ? `${Math.round(o.tokens / n)} / q` : ''),
        el('span', 'bt-found', o ? (o.found.length ? o.found.join(' · ') : 'no topic over 0.5') : ''),
      );
      return li;
    }));
  };
  draw();
  try {
    for (const n of STEPS) {
      $('status-many').textContent = `asking ${n}…`;
      const d = await callJev({ demo: 'batching', email: INBOX[1], tags: n });
      const topic = k => (d.request.questions[k].instructions.match(/about (.*?)\?/) || [, k])[1];
      const found = Object.entries(d.answers).filter(([, p]) => p > GATE).sort((a, b) => b[1] - a[1]).map(([k, p]) => `${topic(k)} ${p2(p)}`);
      out.push({ n, rtt: d.rtt, ms: d.elapsed_ms, tokens: tokensOf(d), found });
      draw();
    }
    const a = out[0], z = out[out.length - 1];
    $('verdict-many').textContent = `1 question took ${a.rtt} ms; 100 questions took ${z.rtt} ms in the same single call.`
      + (a.tokens && z.tokens ? ` Tokens grow only with the question text (${Math.round(a.tokens)} for one, ${num(z.tokens)} for 100), so each question cost ${Math.round(a.tokens)} tokens alone and ${Math.round(z.tokens / 100)} in the batch. Asking those 100 one per call would be 100 round trips and about ${num(a.tokens * 100)} tokens.` : '');
    $('status-many').textContent = '';
  } catch (e) {
    errors.many(e.message); $('status-many').textContent = '';
  } finally { lock(false); }
}

drawBoard('slow'); drawBoard('fast');
meters('slow', { calls: 0, questions: 0, tokens: 0 }, 0);
meters('fast', { calls: 0, questions: 0, tokens: 0 }, 0);
diff();
$('run-slow').onclick = runSlow;
$('run-fast').onclick = runFast;
$('run-many').onclick = runMany;

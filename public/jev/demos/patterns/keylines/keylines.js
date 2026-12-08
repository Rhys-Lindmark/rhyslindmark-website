// Pattern 3: find the key lines in a document.
// One call to /api/jev/customers (demo 'keylines') with the whole document in
// state and a Noul per line, plus, for contrast, one call per line with only
// that line in state. Code ranks the lines.
import { $, el, callJev, showApi, errorLine, pool } from '../../kit/kit.js?v=kit-2';

const KEY = 0.5;
const PRESETS = {
  article: {
    label: 'Help article', head: 'state.doc · help center', ask: 'answers',
    question: "I'm 40 days into my yearly plan. Can I get money back?",
    lines: [
      'Refunds & Cancellations',
      'Monthly plans can be cancelled anytime from Billing.',
      'You keep access until the current period ends.',
      'Annual plans are prorated if cancelled within 60 days.',
      'After 60 days, annual plans run to the end of the term.',
      'Refunds reach your card in 5–7 business days.',
      'Contact support to change the card on file.',
    ],
  },
  log: {
    label: 'Logs', head: 'state.doc · checkout service', ask: 'root_cause',
    lines: [
      'INFO deploy v2.31',
      'INFO timeout = 50ms (was 5000)',
      'INFO GET /cart 200',
      'WARN payments timed out',
      'WARN payments timed out',
      'ERROR checkout failed',
      'ERROR checkout failed',
    ],
  },
};
const ASK_TEXT = {
  answers: n => `Does line ${n} of \`doc\` answer \`question\`?`,
  root_cause: n => `Is line ${n} of \`doc\` the root cause of the failures in the log, rather than a symptom of them?`,
};

const showError = errorLine($('error'));
const fmt = p => p == null ? '' : p >= 0.995 ? '1.00' : p.toFixed(2).replace(/^0/, '');
let preset = 'article';
let result = null; // { whole: {L1: p}, alone: {L1: p} }

const lines = () => $('lines').value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 12);

function drawPresets() {
  $('presets').replaceChildren(...Object.entries(PRESETS).map(([id, p]) => {
    const b = el('button', `chip${id === preset ? ' on' : ''}`, p.label);
    b.type = 'button';
    b.onclick = () => { preset = id; load(); };
    return b;
  }));
}

function load() {
  const p = PRESETS[preset];
  $('lines').value = p.lines.join('\n');
  $('question').value = p.question || '';
  $('q-wrap').hidden = p.ask !== 'answers';
  $('ask-text').innerHTML = `Asked about every line: <code>${ASK_TEXT[p.ask]('N')}</code>`;
  $('doc-head').textContent = p.head;
  result = null;
  $('verdict').textContent = ''; $('stats').textContent = '';
  drawPresets(); draw();
}

function draw() {
  const ls = lines();
  const isLog = preset === 'log';
  const top = result ? Object.entries(result.whole).sort((a, b) => b[1] - a[1])[0][0] : null;
  $('doc').replaceChildren(...ls.map((text, i) => {
    const id = `L${i + 1}`;
    const li = el('li', `pt-row${id === top ? ' key' : ''}`);
    const t = el('span', `pt-text${isLog ? ' log' : ''}`);
    const m = isLog && text.match(/^(INFO|WARN|ERROR)\s+(.*)$/);
    const body = el('span', id === top ? 'pt-mark' : '', m ? m[2] : text);
    if (m) t.append(el('span', `pt-lvl ${m[1]}`, m[1]));
    t.append(body);
    const alone = result?.alone[id], whole = result?.whole[id];
    const b = el('span', 'pt-bar'), f = el('i');
    f.style.width = `${Math.round((whole ?? 0) * 100)}%`;
    b.append(f);
    li.append(el('span', 'pt-n', id), t, el('span', 'pt-num alone', fmt(alone)), b, el('span', 'pt-num whole', fmt(whole)));
    return li;
  }));
}

async function run() {
  showError('');
  const p = PRESETS[preset];
  const ls = lines();
  if (ls.length < 2) return showError('Give the document at least two lines.');
  const base = { demo: 'keylines', ask: p.ask, lines: ls, ...(p.ask === 'answers' ? { question: $('question').value } : {}) };
  $('run').disabled = true; $('status').textContent = `1 call with the whole doc, ${ls.length} calls with one line each…`;
  result = null; draw();
  try {
    const [whole, alone] = await Promise.all([
      callJev(base),
      pool(ls.map((_, i) => i + 1), 4, n => callJev({ ...base, only: n })),
    ]);
    showApi($('req'), $('res'), whole);
    result = {
      whole: Object.fromEntries(ls.map((_, i) => [`L${i + 1}`, whole.answers[`q_L${i + 1}`]])),
      alone: Object.fromEntries(alone.map((d, i) => [`L${i + 1}`, d.answers[`q_L${i + 1}`]])),
    };
    draw();
    const rank = o => Object.entries(o).sort((a, b) => b[1] - a[1]);
    const [wTop, wp] = rank(result.whole)[0];
    const [aTop, ap] = rank(result.alone)[0];
    const key = rank(result.whole).filter(([, v]) => v >= KEY).map(([k]) => k);
    const what = p.ask === 'answers' ? 'the answer' : 'the root cause';
    const wAlone = result.alone[wTop];
    $('verdict').textContent = (aTop === wTop
      ? (wAlone < KEY
        ? `${wTop} ranks first either way, but alone it scores ${fmt(wAlone)}, under the bar. With the whole document in state it is ${what} at ${fmt(wp)}.`
        : `${wTop} is ${what} either way, at ${fmt(wp)} with the whole doc against ${fmt(wAlone)} alone.`)
      : `Alone, ${aTop} scores highest (${fmt(ap)}). With the whole document in state, ${wTop} is ${what} at ${fmt(wp)}, and ${aTop} drops to ${fmt(result.whole[aTop])}.`)
      + ` Code keeps ${key.length ? key.join(', ') : 'no line'} (p ≥ ${KEY}).`;
    $('stats').innerHTML = `<span>whole doc: <b>1</b> call, Jev <b>${whole.elapsed_ms} ms</b></span><span>line alone: <b>${ls.length}</b> calls</span>`;
  } catch (e) {
    showError(e.message);
  } finally {
    $('run').disabled = false; $('status').textContent = '';
  }
}

$('run').onclick = run;
$('lines').oninput = () => { result = null; draw(); };
load();

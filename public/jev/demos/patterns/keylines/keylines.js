// Pattern 3: find the key lines in a document.
// Anti-pattern: one call per line, each with only that line in state, awaited in
// turn. Pattern: one call to /api/jev/customers (demo 'keylines') with the whole
// document in state and a Noul per line. Code ranks the lines.
import { $, el, callJev, showApi, errorLine } from '../../kit/kit.js?v=kit-2';
import { side, drawScore, bar, fmt } from '../patterns.js?v=pt-4';

const KEY = 0.5;
const PRESETS = {
  article: {
    label: 'Help article', head: 'state.doc · help center', ask: 'answers', answer: 'L4',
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
    label: 'Logs', head: 'state.doc · checkout service', ask: 'root_cause', answer: 'L2',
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

const err = { anti: errorLine($('error-anti')), pat: errorLine($('error-pat')) };
let preset = 'article';
let edited = false;
const runs = { anti: null, pat: null }; // { s, scores: {L1: p}, top }

const lines = () => $('lines').value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 12);
const base = () => {
  const p = PRESETS[preset];
  return { demo: 'keylines', ask: p.ask, lines: lines(), ...(p.ask === 'answers' ? { question: $('question').value } : {}) };
};
const top = scores => Object.entries(scores).sort((a, b) => b[1] - a[1])[0];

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
  for (const h of document.querySelectorAll('.doc-head')) h.textContent = p.head;
  edited = false;
  drawPresets(); reset();
}

// One column of scores; the top line is marked (grey for the anti-pattern, pink for the pattern).
function draw(node, scores, cls) {
  const isLog = preset === 'log';
  const best = scores ? top(scores)[0] : null;
  node.replaceChildren(...lines().map((text, i) => {
    const id = `L${i + 1}`, on = id === best;
    const li = el('li', `pt-row${on ? ' key' : ''}`);
    const t = el('span', `pt-text${isLog ? ' log' : ''}`);
    const m = isLog && text.match(/^(INFO|WARN|ERROR)\s+(.*)$/);
    if (m) t.append(el('span', `pt-lvl ${m[1]}`, m[1]));
    t.append(el('span', on ? cls : '', m ? m[2] : text));
    const p = scores?.[id];
    li.append(el('span', 'pt-n', id), t, bar(p, on && cls === 'pt-mark' ? 'pink' : ''), el('span', 'pt-num', fmt(p)));
    return li;
  }));
}

async function runAnti() {
  err.anti(''); $('run-anti').disabled = true;
  try {
    const b = base(), ls = b.lines;
    if (ls.length < 2) throw new Error('Give the document at least two lines.');
    const s = side(), scores = {};
    for (let n = 1; n <= ls.length; n++) {
      $('status-anti').textContent = `call ${n} of ${ls.length}…`;
      const d = s.add(await callJev({ ...b, only: n }));
      scores[`L${n}`] = d.answers[`q_L${n}`];
      draw($('anti'), scores, 'anti-top');
      showApi($('req'), $('res'), d);
    }
    s.done();
    runs.anti = { s, scores, top: top(scores) };
  } catch (e) { err.anti(e.message); }
  finally { $('run-anti').disabled = false; $('status-anti').textContent = ''; score(); }
}

async function runPat() {
  err.pat(''); $('run-pat').disabled = true; $('status-pat').textContent = 'asking…';
  try {
    const b = base(), ls = b.lines;
    if (ls.length < 2) throw new Error('Give the document at least two lines.');
    const s = side();
    const d = s.add(await callJev(b));
    s.done();
    const scores = Object.fromEntries(ls.map((_, i) => [`L${i + 1}`, d.answers[`q_L${i + 1}`]]));
    draw($('pat'), scores, 'pt-mark');
    showApi($('req'), $('res'), d);
    runs.pat = { s, scores, top: top(scores) };
  } catch (e) { err.pat(e.message); }
  finally { $('run-pat').disabled = false; $('status-pat').textContent = ''; score(); }
}

function score() {
  const { anti, pat } = runs;
  const answer = edited ? null : PRESETS[preset].answer;
  const mark = id => answer ? `${id} ${id === answer ? '✓' : '✕'}` : id;
  const showTop = r => r && `${mark(r.top[0])} · ${fmt(r.top[1])}`;
  const better = answer && anti && pat ? (pat.top[0] === answer && anti.top[0] !== answer ? 'pat' : anti.top[0] === answer && pat.top[0] !== answer ? 'anti' : null) : null;
  const atAnswer = r => r && answer ? r.scores[answer] : undefined;
  drawScore($('score'), anti?.s, pat?.s, [
    ['top line', anti, pat, showTop, { better, delta: '' }],
    ...(answer ? [[`${answer} (the ${PRESETS[preset].ask === 'answers' ? 'answer' : 'root cause'})`, atAnswer(anti), atAnswer(pat), fmt, { better: anti && pat ? (atAnswer(pat) > atAnswer(anti) ? 'pat' : atAnswer(anti) > atAnswer(pat) ? 'anti' : null) : null, delta: '' }]] : []),
  ]);
  let v = '';
  if (anti && pat) {
    const what = PRESETS[preset].ask === 'answers' ? 'the answer' : 'the root cause';
    const a = anti.top[0], p = pat.top[0];
    v = a === p
      ? (anti.scores[p] < KEY
        ? `Both put ${p} first, but alone it scores ${fmt(anti.scores[p])}, under the bar; with the whole doc, ${fmt(pat.scores[p])}. One request instead of ${anti.s.calls}.`
        : `Both find ${p} (${fmt(anti.scores[p])} alone, ${fmt(pat.scores[p])} with the whole doc). Same answer, one request instead of ${anti.s.calls}.`)
      : `Alone, ${a} wins (${fmt(anti.top[1])}). With the whole doc, ${p} is ${what} (${fmt(pat.top[1])}). One request instead of ${anti.s.calls}.`;
  }
  $('verdict').textContent = v;
}

function reset() {
  runs.anti = runs.pat = null;
  draw($('anti'), null); draw($('pat'), null);
  score();
}

$('lines').oninput = () => { edited = true; reset(); };
$('question').oninput = () => { edited = true; reset(); };
$('run-anti').onclick = runAnti;
$('run-pat').onclick = runPat;
$('run-both').onclick = async () => { await runAnti(); await runPat(); };
load();

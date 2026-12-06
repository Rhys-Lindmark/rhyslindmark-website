// Caretta demo. Speech recognition streams partial transcripts; each one goes to
// /api/jev (demo: 'caretta'), which asks Jev one Noul (wording lives in
// functions/api/jev.js, carettaQuestions). Everything here is plain code:
// scheduling calls, and the rule that decides when to fetch an answer card.
import { createFlow } from './flow.js?v=flow-3';
const $ = id => document.getElementById(id);
const flow = createFlow($('fl-svg'), $('fl-log'));
const YES = 0.7, NO = 0.3;           // p >= YES reads as yes, p <= NO as no
const MIN_WORDS = 2;                 // one word ("so", "how") isn't worth a call
const EARLIER = 4;                   // finished lines sent as context
const band = p => p >= YES ? 'yes' : p <= NO ? 'no' : 'unsure';

// ---- The decision: two steps, two Nouls -------------------------------------
// Each call answers `asking` (is the buyer asking a question?) and `clear` (do the
// words already say what they want to know?).
//   DETECT: `needed` asking-yeses in a row → a card appears, "getting ready"
//           (customer-tasks problem 13). At "how long does" we know a question
//           is coming, not what it is.
//   FETCH:  after DETECT, asking and clear both yes → look up the answer.
// A no (or a new sentence) re-arms. `clear` is asked on every call but read only
// after DETECT (a speculative question: it rides in the same request for free).
const trigger = { needed: 2, run: 0, armed: true, stage: 'idle' };  // idle → detected → fetching
function decide(p, clear) {
  if (p >= YES) trigger.run += 1; else trigger.run = 0;
  const ev = { detect: false, fetch: false, dropped: false };
  if (trigger.armed && trigger.run >= trigger.needed) { ev.detect = true; trigger.armed = false; trigger.stage = 'detected'; }
  if (trigger.stage === 'detected' && p >= YES && clear >= YES) { ev.fetch = true; trigger.stage = 'fetching'; }
  if (p <= NO) { ev.dropped = trigger.stage === 'detected'; trigger.armed = true; trigger.run = 0; trigger.stage = 'idle'; }
  return ev;
}
function newUtterance() { trigger.armed = true; trigger.run = 0; trigger.stage = 'idle'; }
// What code did with one answer, in words (shared by the diagram and the whiteboard).
function decisionLabel(pt) {
  if (pt.stale) return 'late: sentence ended';
  if (pt.detect && pt.fetch) return 'DETECT + FETCH';
  if (pt.fetch) return 'FETCH: question is clear';
  if (pt.detect) return 'DETECT: get ready';
  if (trigger.stage === 'detected') return 'detected: not clear yet';
  if (trigger.stage === 'fetching') return 'fetching already';
  if (pt.pa >= YES) return `yes, ${trigger.run} of ${trigger.needed}: wait`;
  if (pt.pa <= NO) return 'no: re-armed';
  return 'not sure: run reset';
}

// ---- State ------------------------------------------------------------------
let lines = [];          // finished utterances [{text, cards}]
let now = '';            // what the buyer is saying right now
let utterance = 0;       // index of the current utterance
let openCard = null, escalations = 0;     // the card waiting for its question to become clear
let inflight = false, lastSent = '', points = [], cards = [], started = 0, calls = 0, failures = 0;
let recognition = null, listening = false, sample = null;

// ---- Calls: one in flight, newest partial wins -----------------------------
function schedule() {
  if (inflight) return;
  const text = now.trim();
  if (!text || text === lastSent || text.split(/\s+/).length < MIN_WORDS) return;
  send(text, utterance);
}
async function send(text, utt) {
  inflight = true; lastSent = text;
  const earlier = lines.slice(-EARLIER).map(l => l.text);
  const t = (performance.now() - started) / 1000;
  flow.sent(text);
  const t0 = performance.now();
  try {
    const r = await fetch('/api/jev', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ demo: 'caretta', now: text, earlier: earlier.length ? earlier : undefined, escalate: $('ct-escalate').checked }), signal: AbortSignal.timeout(15000) });
    let data; try { data = await r.json(); } catch { throw new Error('The server returned an unreadable response.'); }
    if (!r.ok) throw new Error(data.needs_human ? 'Log in to /jev to run this demo.' : (data.error || 'Jev could not answer.'));
    calls++; showError('');
    // A partial from an utterance that has since finished still counts toward its own run only.
    const stale = utt !== utterance;
    // Cascade: where Jev wasn't sure and the bigger model answered, code uses its answer.
    const esc = data.escalated || {};
    const use = (p, e) => e && !e.failed ? (e.answer ? 1 : 0) : p;
    const pa = use(data.p, esc.asking), pc = use(data.clear, esc.clear);
    if (esc.asking || esc.clear) escalations++;
    const ev = stale ? {} : decide(pa, pc);
    const pt = { t, p: data.p, clear: data.clear, pa, pc, esc, text, utt, detect: !!ev.detect, fetch: !!ev.fetch, stale, ms: data.elapsed_ms, rtt: Math.round(performance.now() - t0) };
    pt.fired = pt.detect;
    points.push(pt);
    if (ev.dropped) closeCard('The buyer moved on before the question was clear.');
    if (ev.detect) addCard(pt);
    if (ev.fetch) fetchCard(pt);
    flow.answered({ esc, p: pt.p, clear: pt.clear, band: band(pt.pa), ms: pt.ms, rtt: pt.rtt, decision: decisionLabel(pt), detect: pt.detect, fetch: pt.fetch, text, t });
    renderCall(data, pt);
    renderChart();
  } catch (e) {
    failures++;
    const msg = e.name === 'TimeoutError' ? 'A call timed out. It is not counted as a no.' : e.message;
    showError(msg); flow.failed(msg);
  } finally {
    inflight = false;
    renderStats();
    schedule();
  }
}

// ---- Transcript events (from the mic or the sample) ------------------------
function partial(text) { if (!started) started = performance.now(); now = text; flow.heard(); renderTranscript(); schedule(); }
function final(text) {
  text = text.trim();
  if (text) lines.push({ text, utt: utterance });
  now = ''; utterance++; lastSent = ''; newUtterance();
  closeCard('The sentence ended before the question was clear.');
  points.push({ t: (performance.now() - started) / 1000, gap: true });
  renderTranscript(); renderChart();
}

// ---- Microphone -------------------------------------------------------------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (!SR) { $('ct-mic').disabled = true; $('ct-support').textContent = 'This browser has no speech recognition (try Chrome or Safari). The sample call still works.'; }
function startMic() {
  stopAll();
  recognition = new SR();
  recognition.continuous = true; recognition.interimResults = true; recognition.lang = 'en-US';
  recognition.onresult = e => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) final(r[0].transcript); else interim += r[0].transcript;
    }
    if (interim.trim()) partial(interim.trim());
  };
  recognition.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') showError(e.error === 'not-allowed' ? 'Microphone access was blocked.' : `Speech recognition error: ${e.error}`); };
  recognition.onend = () => { if (listening) { try { recognition.start(); } catch {} } };
  listening = true; recognition.start(); setRunning(true); flow.mode('listening');
}

// ---- Sample call: word-by-word partials, like a recognizer ------------------
const SCRIPT = [
  'thanks for jumping on today',
  'so we have about forty reps right now and we use salesforce',
  'how long does it take to roll out to a team our size',
  'okay yeah that makes sense',
  'and do you integrate with gong or would we have to replace it',
  'we would also need single sign on',
  'what does pricing look like for the enterprise plan',
];
function startSample() {
  stopAll(); setRunning(true); flow.mode('sample call');
  let li = 0, wi = 0, cancelled = false;
  const step = () => {
    if (cancelled) return;
    if (li >= SCRIPT.length) { stopAll(); return; }
    const words = SCRIPT[li].split(' ');
    wi++;
    if (wi <= words.length) { partial(words.slice(0, wi).join(' ')); sample.timer = setTimeout(step, 230); }
    else { final(SCRIPT[li]); li++; wi = 0; sample.timer = setTimeout(step, 900); }
  };
  sample = { timer: setTimeout(step, 200), cancel() { cancelled = true; clearTimeout(this.timer); } };
}
function stopAll() {
  listening = false;
  if (recognition) { try { recognition.stop(); } catch {} recognition = null; }
  if (sample) { sample.cancel(); sample = null; }
  if (now.trim()) final(now);
  setRunning(false); flow.mode('off');
}
function setRunning(on) { $('ct-stop').disabled = !on; $('ct-mic').disabled = on || !SR; $('ct-sample').disabled = on; }

// ---- Rendering ---------------------------------------------------------------
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
function showError(msg) { $('ct-error').textContent = msg; $('ct-error').hidden = !msg; }
function renderTranscript() {
  const ol = $('ct-transcript'); ol.replaceChildren();
  for (const l of lines.slice(-8)) {
    const li = el('li', 'ct-line', l.text);
    if (cards.some(c => c.utt === l.utt)) li.classList.add('asked');
    ol.append(li);
  }
  if (now) { const li = el('li', 'ct-line ct-now', now); li.append(el('span', 'ct-caret')); ol.append(li); }
  if (!ol.children.length) ol.append(el('li', 'ct-empty', 'Listening…'));
}
// A card has two moments: DETECT (getting ready) and FETCH (the question is clear).
function addCard(pt) {
  cards.push(pt);
  const ol = $('ct-cards'); if (cards.length === 1) ol.replaceChildren();
  const li = el('li', 'ct-card detected');
  const q = el('q', '', pt.text);
  const status = el('span', 'ct-card-s', 'Getting ready: a question is coming, but it doesn’t say what yet.');
  li.append(el('span', 'ct-card-k', `① ${pt.t.toFixed(1)} s · detected · asking ${pt.p.toFixed(2)} (${trigger.needed} yes in a row) · clear ${pt.clear.toFixed(2)}`), q, status);
  ol.prepend(li);
  pt.card = { li, q, status };
  openCard = pt;
  renderCardCount();
}
function fetchCard(pt) {
  if (!openCard) return;
  const { li, q, status } = openCard.card;
  li.classList.replace('detected', 'fetching');
  q.textContent = pt.text;
  li.insertBefore(el('span', 'ct-card-k', `② ${pt.t.toFixed(1)} s · clear ${pt.clear.toFixed(2)} · ${Math.round((pt.t - openCard.t) * 1000)} ms after ①`), status);
  status.textContent = 'Fetching the answer now, while the buyer is still talking.';
  openCard.fetched = true; openCard = null;
  renderCardCount();
}
function closeCard(why) {
  if (!openCard) return;
  openCard.card.li.classList.replace('detected', 'dropped');
  openCard.card.status.textContent = why;
  openCard = null;
}
function renderCardCount() {
  $('ct-fired-n').textContent = `${cards.length} detected · ${cards.filter(c => c.fetched).length} fetched`;
}
function renderCall(data, pt) {
  $('ct-request').textContent = JSON.stringify(data.request, null, 2);
  $('ct-response').textContent = JSON.stringify(data.response, null, 2);
  $('wb-state').textContent = JSON.stringify(data.request.state, null, 2);
  const qs = data.request.questions;
  $('wb-question').textContent = `asking: “${qs.asking.instructions.split('. ').pop()}”\n\nclear: “${qs.clear.instructions.split('. ').pop()}”`;
  $('wb-p').textContent = `${pt.p.toFixed(2)} · ${pt.clear.toFixed(2)}`;
  const b = band(pt.p); $('wb-band').textContent = 'asking · clear'; $('wb-band').className = `wb-band ${b}`;
  $('wb-ms').textContent = `${pt.ms} ms at the server`;
  const escNote = ['asking', 'clear'].filter(k => pt.esc[k]).map(k => pt.esc[k].failed ? `${k}: bigger model failed, kept Jev's answer` : `${k}: bigger model said ${pt.esc[k].answer ? 'yes' : 'no'} (${pt.esc[k].ms} ms)`).join(' · ');
  $('wb-decision').textContent = decisionLabel(pt) + (escNote ? `\n↑ ${escNote}` : '');
  $('wb').classList.toggle('fired', pt.detect || pt.fetch);
  $('wb-run').textContent = `run = ${trigger.run} · armed = ${trigger.armed} · stage = ${trigger.stage}`;
}
function renderStats() {
  const answered = points.filter(p => !p.gap);
  const ms = answered.map(p => p.ms).sort((a, b) => a - b);
  const med = ms.length ? ms[Math.floor(ms.length / 2)] : null;
  $('ct-stats').textContent = calls ? `${calls} calls${med !== null ? ` · median ${med} ms` : ''}${escalations ? ` · ${escalations} sent to the bigger model` : ''}${failures ? ` · ${failures} failed` : ''}` : '';
}
function renderChart() {
  const svg = $('ct-chart'), W = svg.clientWidth || 700, H = 160, L = 34, R = 8, T = 8, B = 22;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const tMax = Math.max(10, ...points.map(p => p.t));
  const x = t => L + (W - L - R) * t / tMax, y = p => T + (H - T - B) * (1 - p);
  const ns = 'http://www.w3.org/2000/svg';
  const add = (tag, attrs, text) => { const e = document.createElementNS(ns, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text) e.textContent = text; svg.append(e); return e; };
  svg.replaceChildren();
  add('rect', { x: L, y: y(1), width: W - L - R, height: y(YES) - y(1), class: 'zone yes' });
  add('rect', { x: L, y: y(NO), width: W - L - R, height: y(0) - y(NO), class: 'zone no' });
  for (const v of [0, NO, YES, 1]) { add('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }); add('text', { x: L - 6, y: y(v) + 4, class: 'tick', 'text-anchor': 'end' }, v.toFixed(1)); }
  add('text', { x: W - R, y: H - 6, class: 'tick', 'text-anchor': 'end' }, `${tMax.toFixed(0)} s`);
  // One line segment per utterance; a dashed rule where a new one starts.
  let d = '', pen = 'M';
  for (const p of points) {
    if (p.gap) { add('line', { x1: x(p.t), x2: x(p.t), y1: T, y2: H - B, class: 'gap' }); pen = 'M'; continue; }
    d += `${pen}${x(p.t).toFixed(1)},${y(p.p).toFixed(1)}`; pen = 'L';
  }
  if (d) add('path', { d, class: 'line' });
  for (const p of points) {
    if (p.gap) continue;
    const c2 = add('circle', { cx: x(p.t), cy: y(p.clear), r: p.fetch ? 6 : 3, class: `pt2${p.fetch ? ' fetch' : ''}` });
    const t2 = document.createElementNS(ns, 'title'); t2.textContent = `${p.t.toFixed(1)} s · clear ${p.clear.toFixed(2)} · “${p.text}”`; c2.append(t2);
    const c = add('circle', { cx: x(p.t), cy: y(p.p), r: p.fired ? 6 : 3.5, class: `pt ${band(p.p)}${p.fired ? ' fire' : ''}${p.esc && (p.esc.asking || p.esc.clear) ? ' esc' : ''}` });
    const title = document.createElementNS(ns, 'title'); title.textContent = `${p.t.toFixed(1)} s · p ${p.p.toFixed(2)} · “${p.text}”`; c.append(title);
  }
}

// ---- Wiring ------------------------------------------------------------------
$('ct-mic').onclick = startMic;
$('ct-sample').onclick = startSample;
$('ct-stop').onclick = stopAll;
$('ct-clear').onclick = () => {
  stopAll(); lines = []; now = ''; points = []; cards = []; openCard = null; escalations = 0; calls = 0; failures = 0; started = 0; lastSent = ''; newUtterance(); flow.reset();
  $('ct-transcript').replaceChildren(el('li', 'ct-empty', 'Cleared.')); $('ct-cards').replaceChildren(el('li', 'ct-empty', 'When code decides the buyer is asking, a card starts here.'));
  $('ct-fired-n').textContent = ''; renderStats(); renderChart();
};
for (const b of document.querySelectorAll('#ct-needed button')) b.onclick = () => {
  trigger.needed = Number(b.dataset.n);
  for (const o of document.querySelectorAll('#ct-needed button')) o.setAttribute('aria-pressed', String(o === b));
};
window.addEventListener('resize', renderChart);
renderChart();

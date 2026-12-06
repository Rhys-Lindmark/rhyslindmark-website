// Caretta demo. Speech recognition streams partial transcripts; each one goes to
// /api/jev (demo: 'caretta'), which asks Jev one Noul (wording lives in
// functions/api/jev.js, carettaQuestions). Everything here is plain code:
// scheduling calls, and the rule that decides when to fetch an answer card.
import { createFlow } from './flow.js?v=flow-1';
const $ = id => document.getElementById(id);
const flow = createFlow($('fl-svg'), $('fl-log'));
const YES = 0.7, NO = 0.3;           // p >= YES reads as yes, p <= NO as no
const MIN_WORDS = 2;                 // one word ("so", "how") isn't worth a call
const EARLIER = 4;                   // finished lines sent as context
const band = p => p >= YES ? 'yes' : p <= NO ? 'no' : 'unsure';

// ---- The decision (customer-tasks problem 13, streaming) -------------------
// Fire when `needed` answered partials in a row are yes. After firing, wait for
// a no (or a new utterance) before firing again.
const trigger = { needed: 2, run: 0, armed: true };
function decide(p) {
  if (p >= YES) trigger.run += 1; else trigger.run = 0;
  let fired = false;
  if (trigger.armed && trigger.run >= trigger.needed) { fired = true; trigger.armed = false; }
  if (p <= NO) { trigger.armed = true; trigger.run = 0; }
  return fired;
}
function newUtterance() { trigger.armed = true; trigger.run = 0; }
// What code did with one answer, in words (shared by the diagram and the whiteboard).
function decisionLabel(pt) {
  if (pt.stale) return 'late: sentence ended';
  if (pt.fired) return 'FIRE: fetch the card';
  if (!trigger.armed) return 'fired already: wait';
  if (pt.p >= YES) return `yes, ${trigger.run} of ${trigger.needed}: wait`;
  if (pt.p <= NO) return 'no: re-armed';
  return 'not sure: run reset';
}

// ---- State ------------------------------------------------------------------
let lines = [];          // finished utterances [{text, cards}]
let now = '';            // what the buyer is saying right now
let utterance = 0;       // index of the current utterance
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
    const r = await fetch('/api/jev', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ demo: 'caretta', now: text, earlier: earlier.length ? earlier : undefined }), signal: AbortSignal.timeout(15000) });
    let data; try { data = await r.json(); } catch { throw new Error('The server returned an unreadable response.'); }
    if (!r.ok) throw new Error(data.needs_human ? 'Log in to /jev to run this demo.' : (data.error || 'Jev could not answer.'));
    calls++; showError('');
    // A partial from an utterance that has since finished still counts toward its own run only.
    const stale = utt !== utterance;
    const fired = stale ? false : decide(data.p);
    const pt = { t, p: data.p, text, utt, fired, stale, ms: data.elapsed_ms, rtt: Math.round(performance.now() - t0) };
    points.push(pt);
    if (fired) addCard(pt);
    flow.answered({ p: pt.p, band: band(pt.p), ms: pt.ms, rtt: pt.rtt, decision: decisionLabel(pt), fire: fired, text, t });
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
function addCard(pt) {
  cards.push(pt);
  const ol = $('ct-cards'); if (cards.length === 1) ol.replaceChildren();
  const li = el('li', 'ct-card');
  li.append(el('span', 'ct-card-k', `${pt.t.toFixed(1)} s · p = ${pt.p.toFixed(2)} · ${trigger.needed} yes in a row`));
  li.append(el('q', '', pt.text));
  li.append(el('span', 'note', 'Caretta would start fetching the answer card now, before the buyer finishes.'));
  ol.prepend(li);
  $('ct-fired-n').textContent = `${cards.length} fired`;
}
function renderCall(data, pt) {
  $('ct-request').textContent = JSON.stringify(data.request, null, 2);
  $('ct-response').textContent = JSON.stringify(data.response, null, 2);
  $('wb-state').textContent = JSON.stringify(data.request.state, null, 2);
  $('wb-question').textContent = `“${data.request.questions.asking.instructions.split('. ').pop()}”`;
  $('wb-p').textContent = `p = ${pt.p.toFixed(2)}`;
  const b = band(pt.p); $('wb-band').textContent = b === 'unsure' ? 'not sure' : b; $('wb-band').className = `wb-band ${b}`;
  $('wb-ms').textContent = `${pt.ms} ms at the server`;
  $('wb-decision').textContent = decisionLabel(pt);
  $('wb').classList.toggle('fired', pt.fired);
  $('wb-run').textContent = `run = ${trigger.run} · armed = ${trigger.armed}`;
}
function renderStats() {
  const answered = points.filter(p => !p.gap);
  const ms = answered.map(p => p.ms).sort((a, b) => a - b);
  const med = ms.length ? ms[Math.floor(ms.length / 2)] : null;
  $('ct-stats').textContent = calls ? `${calls} calls${med !== null ? ` · median ${med} ms` : ''}${failures ? ` · ${failures} failed` : ''}` : '';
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
    const c = add('circle', { cx: x(p.t), cy: y(p.p), r: p.fired ? 6 : 3.5, class: `pt ${band(p.p)}${p.fired ? ' fire' : ''}` });
    const title = document.createElementNS(ns, 'title'); title.textContent = `${p.t.toFixed(1)} s · p ${p.p.toFixed(2)} · “${p.text}”`; c.append(title);
  }
}

// ---- Wiring ------------------------------------------------------------------
$('ct-mic').onclick = startMic;
$('ct-sample').onclick = startSample;
$('ct-stop').onclick = stopAll;
$('ct-clear').onclick = () => {
  stopAll(); lines = []; now = ''; points = []; cards = []; calls = 0; failures = 0; started = 0; lastSent = ''; newUtterance(); flow.reset();
  $('ct-transcript').replaceChildren(el('li', 'ct-empty', 'Cleared.')); $('ct-cards').replaceChildren(el('li', 'ct-empty', 'When code decides the buyer is asking, a card starts here.'));
  $('ct-fired-n').textContent = ''; renderStats(); renderChart();
};
for (const b of document.querySelectorAll('#ct-needed button')) b.onclick = () => {
  trigger.needed = Number(b.dataset.n);
  for (const o of document.querySelectorAll('#ct-needed button')) o.setAttribute('aria-pressed', String(o === b));
};
window.addEventListener('resize', renderChart);
renderChart();

// Exa + Jev: the page sends a query and questions to /api/jev (demo: 'exa'). The server
// searches Exa, asks Jev once over the top results, and attaches a verdict per answer
// (functions/_lib/exa-decisions.js). This page only draws what comes back.
import { createFlow } from './flow.js?v=exa-flow-1';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = p => (typeof p === 'number' ? p.toFixed(2) : '—');
const json = v => JSON.stringify(v, null, 2);

const PRESETS = [
  { label: 'Fireworks AI: raised recently?', query: 'Has Fireworks AI announced a funding round in the last 12 months?', questions: {
    raised_12m: { type: 'noul', instructions: 'Do the pages in `results` report that Fireworks AI announced a funding round in the 12 months before December 2026?', criteria: { true: 'A page reports a new round, such as a Series C or a raise of a stated amount, announced in 2026 or late 2025.', false: 'The pages describe only older rounds, or no round at all.' } },
    deployment: { type: 'choice', instructions: 'According to `results`, where does Fireworks AI run the models it serves?', criteria: { cloud: 'Only on Fireworks’ own cloud, as a hosted API.', customer: 'Only inside the customer’s own cloud or data center.', both: 'Both as a hosted API and inside the customer’s own cloud.' } },
  } },
  { label: 'Treg: pay per call?', query: 'Treg OpenRouter for agent tools pricing', questions: {
    per_call: { type: 'noul', instructions: 'Do the pages in `results` say Treg charges per call or per use, rather than a monthly subscription?', criteria: { true: 'A page says users pay for what they use, per call or per lookup.', false: 'A page says Treg charges a flat subscription, or the pages say nothing about price.' } },
    open_source: { type: 'noul', instructions: 'Do the pages in `results` say Treg’s code is open source?', criteria: { true: 'A page says the code is open source or links its public repository.', false: 'The pages describe Treg as closed or say nothing about its code.' } },
  } },
  { label: 'Jev: what kind of model?', query: 'TypeSafe AI Jev System One model', questions: {
    calibrated: { type: 'noul', instructions: 'Do the pages in `results` say Jev returns calibrated probabilities with its answers?', criteria: { true: 'A page says Jev’s answers come with probabilities that are calibrated.', false: 'The pages say nothing about calibration, or say the probabilities are not calibrated.' } },
    kind: { type: 'choice', instructions: 'How do the pages in `results` describe Jev?', criteria: { chat_llm: 'A chat model that writes free text, like ChatGPT.', decision_model: 'A model that answers typed questions (yes/no, a choice, a score) with probabilities.', search_engine: 'A search engine that finds web pages.' } },
  } },
];

let busy = false;
const flow = createFlow($('fl-svg'), $('fl-log'));
function load(i) {
  const p = PRESETS[i];
  $('ex-query').value = p.query;
  $('ex-questions').value = json(p.questions);
  document.querySelectorAll('#ex-presets .chip').forEach((b, j) => b.classList.toggle('active', j === i));
  countQuestions();
}
function countQuestions() {
  try { const n = Object.keys(JSON.parse($('ex-questions').value)).length; $('ex-qcount').textContent = `· ${n} question${n === 1 ? '' : 's'}, one Jev call`; }
  catch { $('ex-qcount').textContent = '· not valid JSON yet'; }
}
function showError(msg) { $('ex-error').textContent = msg || ''; $('ex-error').hidden = !msg; }

async function run(e) {
  e?.preventDefault();
  if (busy) return;
  showError('');
  let questions;
  try { questions = JSON.parse($('ex-questions').value); } catch { return showError('The questions aren’t valid JSON.'); }
  busy = true; $('ex-run').disabled = true; $('ex-status').textContent = 'Searching…';
  flow.sent($('ex-query').value.trim(), Object.keys(questions || {}).length);
  const started = performance.now();
  try {
    const r = await fetch('/api/jev', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ demo: 'exa', query: $('ex-query').value, questions }), signal: AbortSignal.timeout(45000) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.needs_human ? 'Log in to /jev to run this demo.' : (data.error || 'The search failed.'));
    render(data, Math.round(performance.now() - started));
  } catch (err) {
    flow.failed(err.name === 'TimeoutError' ? 'timed out' : err.message);
    showError(err.name === 'TimeoutError' ? 'The search took too long. Try again.' : err.message);
    $('ex-status').textContent = '';
  } finally { busy = false; $('ex-run').disabled = false; }
}

function render(d, roundTrip) {
  const dec = d.decisions || {}, failed = !!dec.error;
  flow.answered(d, roundTrip);
  $('ex-status').textContent = `Exa ${d.exa_ms} ms · Jev ${d.jev_ms} ms · ${roundTrip} ms round trip`;
  whiteboard(d);

  const qs = d.jev_request?.questions || {};
  if (failed) {
    const why = { no_text: 'No result had text for Jev to read, so there was no Jev call.', bad_answer: 'Jev’s reply was malformed, so the proxy dropped it.' }[dec.error] || `The Jev call failed (${dec.error}). The results still came back; nothing was read as “no”.`;
    $('ex-decisions').innerHTML = `<li class="ex-d"><div class="ex-d-head"><span class="ex-d-q">${esc(why)}</span><span class="ex-verdict err">${esc(dec.error)}</span></div></li>`;
    $('ex-dnote').textContent = '';
  } else {
    $('ex-decisions').innerHTML = Object.entries(dec.answers).map(([id, a]) => {
      const cls = a.verdict === 'yes' ? 'yes' : a.verdict === 'no' ? 'no' : a.verdict === 'unsure' ? 'unsure' : 'pick';
      const bars = a.type === 'noul'
        ? bar('p(yes)', a.noul, a.noul >= 0.7)
        : Object.entries(a.probabilities).sort((x, y) => y[1] - x[1]).map(([k, p], i) => bar(k, p, i === 0 && p >= 0.7)).join('');
      return `<li class="ex-d"><div class="ex-d-head"><span class="ex-d-id">${esc(id)} · ${a.type}</span><span class="ex-verdict ${cls}">${esc(a.verdict)}</span></div><span class="ex-d-q">${esc(qs[id]?.instructions)}</span><div class="ex-bars">${bars}</div></li>`;
    }).join('');
    $('ex-dnote').textContent = `from ${dec.sources.length} source${dec.sources.length === 1 ? '' : 's'}`;
  }

  const read = new Map((d.jev_request?.state.results || []).map(r => [r.url, r.n]));
  $('ex-results').innerHTML = d.results.length ? d.results.map(r => {
    const n = read.get(r.url), host = (() => { try { return new URL(r.url).hostname.replace(/^www\./, ''); } catch { return ''; } })();
    return `<li class="ex-r"><span class="ex-n ${n ? '' : 'skip'}" title="${n ? 'Jev read this result' : r.highlights.length ? 'Past the top five: Jev didn’t read it' : 'No text: Jev didn’t read it'}">${n || '–'}</span><div><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)}</a><div class="ex-meta">${esc(host)}${r.publishedDate ? ' · ' + esc(r.publishedDate) : ''}</div>${r.highlights[0] ? `<p>${esc(r.highlights[0].slice(0, 220))}${r.highlights[0].length > 220 ? '…' : ''}</p>` : ''}</div></li>`;
  }).join('') : '<li class="ex-empty">Exa found nothing for this search.</li>';
  $('ex-rnote').textContent = `${read.size} of ${d.results.length} read by Jev`;

  $('ex-exa-req').textContent = json(d.exa_request);
  $('ex-jev-req').textContent = d.jev_request ? json(d.jev_request) : 'No call: no result had text.';
  $('ex-jev-res').textContent = d.jev_response ? json(d.jev_response) : failed ? `{ "error": "${dec.error}" }` : '—';
  $('ex-out').textContent = json({ results: d.results.map(r => ({ url: r.url, title: r.title })), decisions: dec });
}
// The whiteboard: the latest Jev call as state → questions → answers → decisions.
function whiteboard(d) {
  const req = d.jev_request, dec = d.decisions || {};
  if (!req) { $('wb-state').textContent = 'No result had text, so there was no Jev call.'; $('wb-question').textContent = $('wb-answers').textContent = '—'; $('wb-decision').textContent = '{ error: "no_text" }'; $('wb-ms').textContent = ''; return; }
  $('wb-state').textContent = `query: "${req.state.query}"\nresults:\n` + req.state.results.map(r => `  ${r.n}. ${trunc(r.title, 44)}\n     "${trunc(r.text, 70)}"`).join('\n');
  $('wb-question').textContent = Object.entries(req.questions).map(([id, q]) => `${id} (${q.type})\n${q.instructions}` + (q.type === 'choice' ? `\n→ ${Object.keys(q.criteria).join(' | ')}` : '')).join('\n\n');
  const a = d.jev_response?.answers;
  $('wb-answers').textContent = dec.error && !a ? `error: ${dec.error}` : Object.entries(a || {}).map(([id, x]) => typeof x?.noul === 'number' ? `${id}: p = ${pct(x.noul)}` : `${id}: ` + Object.entries(x?.probabilities || {}).map(([k, p]) => `${k} ${pct(p)}`).join(', ')).join('\n');
  $('wb-ms').textContent = `${d.jev_ms} ms`;
  $('wb-decision').textContent = dec.error ? `{ error: "${dec.error}" }\nnever read as "no"` : Object.entries(dec.answers).map(([id, x]) => `${id} → ${x.verdict}`).join('\n');
  $('wb').classList.toggle('fired', !dec.error);
}
const trunc = (s, n) => (s = String(s ?? '')).length > n ? s.slice(0, n - 1) + '…' : s;
const bar = (k, p, top) => `<div class="ex-bar ${top ? 'top' : ''}"><span>${esc(k)}</span><i><b style="width:${Math.round(p * 100)}%"></b></i><em>${pct(p)}</em></div>`;

$('ex-presets').innerHTML = PRESETS.map((p, i) => `<button class="chip" type="button" data-i="${i}">${esc(p.label)}</button>`).join('');
$('ex-presets').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) load(Number(b.dataset.i)); });
$('ex-questions').addEventListener('input', countQuestions);
$('ex-form').addEventListener('submit', run);
load(0);

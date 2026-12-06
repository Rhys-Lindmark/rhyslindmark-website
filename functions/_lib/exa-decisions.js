// Exa + Jev (/jev/demos/exa/). A small proxy in front of Exa search: run the search as
// usual, send the top results to Jev in ONE call with the caller's questions, and return
// the results with Jev's answers attached. Jev judges; code turns each answer into a
// verdict. A failed Jev call is an error on the decisions, never a "no": the results
// still go back. Same shape as customer-tasks problem 6 (jev_request / attach_decisions).
import { lintInput } from './jev-lint.js';

export const EXA_ENDPOINT = 'https://api.exa.ai/search';
export const EXA_MAX_QUERY = 300, EXA_MAX_QUESTIONS = 6, EXA_NUM_RESULTS = 8, EXA_TOP = 5, EXA_MAX_CHARS = 700;
export const YES = 0.7, NO = 0.3;
const ID = /^[a-z][a-z0-9_]{0,39}$/;
const prob = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

// { query, questions } with Nouls and Choices only, or null.
export function exaInput(body) {
  const query = typeof body?.query === 'string' ? body.query.trim() : '';
  if (query.length < 3 || query.length > EXA_MAX_QUERY) return null;
  const qs = body.questions;
  if (!qs || typeof qs !== 'object' || Array.isArray(qs)) return null;
  const entries = Object.entries(qs);
  if (!entries.length || entries.length > EXA_MAX_QUESTIONS) return null;
  const questions = {};
  for (const [id, q] of entries) {
    const input = lintInput(q);
    if (!ID.test(id) || !input || !['noul', 'choice'].includes(input.type)) return null;
    if (input.type === 'choice' && Object.keys(input.criteria || {}).length < 2) return null;
    questions[id] = input;
  }
  return { query, questions };
}

export const exaSearchBody = query => ({ query, type: 'auto', numResults: EXA_NUM_RESULTS, contents: { highlights: true } });

// Exa's results, trimmed to what the page shows and Jev reads. http(s) URLs only.
export function cleanResults(data) {
  const web = r => { try { return ['https:', 'http:'].includes(new URL(r.url).protocol); } catch { return false; } };
  return (Array.isArray(data?.results) ? data.results : []).filter(r => r && typeof r.url === 'string' && web(r)).slice(0, EXA_NUM_RESULTS).map(r => ({
    url: r.url,
    title: String(r.title || r.url).slice(0, 300),
    publishedDate: typeof r.publishedDate === 'string' ? r.publishedDate.slice(0, 10) : null,
    highlights: (Array.isArray(r.highlights) ? r.highlights : []).filter(h => typeof h === 'string' && h.trim()).slice(0, 3).map(h => h.trim().slice(0, 1200)),
  }));
}

// Problem 6 (a): the first `top` results that have text, numbered, highlights joined and cut.
// null when no result has text: nothing for Jev to read.
export function jevRequest(model, query, results, questions, top = EXA_TOP, maxChars = EXA_MAX_CHARS) {
  const rows = [];
  for (const r of results) {
    if (!r.highlights.length) continue;
    rows.push({ n: rows.length + 1, url: r.url, title: r.title, text: r.highlights.join(' ... ').slice(0, maxChars) });
    if (rows.length === top) break;
  }
  return rows.length ? { model, state: { query, results: rows }, questions } : null;
}

// The decision, in code: a verdict per answer, or null if the answer is malformed.
export function verdict(q, a) {
  if (!a || typeof a !== 'object') return null;
  if (q.type === 'noul') return !prob(a.noul) ? null : a.noul >= YES ? 'yes' : a.noul <= NO ? 'no' : 'unsure';
  const p = a.probabilities;
  if (!p || typeof p !== 'object' || !Object.keys(p).length || !Object.values(p).every(prob)) return null;
  const best = Object.keys(p).reduce((b, k) => (p[k] > p[b] ? k : b));
  return p[best] >= YES ? best : 'unsure';
}

// Problem 6 (b): the decisions block for one search.
export function attachDecisions(request, jev) {
  if (!request) return { error: 'no_text' };
  if (!jev || jev.error) return { error: `jev_${jev?.error ?? 'none'}` };
  const answers = {};
  for (const [id, q] of Object.entries(request.questions)) {
    const a = jev.answers?.[id], v = verdict(q, a);
    if (v === null) return { error: 'bad_answer' };
    answers[id] = q.type === 'noul'
      ? { type: 'noul', noul: a.noul, verdict: v }
      : { type: 'choice', choice: a.choice, probabilities: a.probabilities, confidence: prob(a.confidence) ? a.confidence : null, verdict: v };
  }
  return { answers, sources: request.state.results.map(r => r.url) };
}

const EXA_ERRORS = { 401: 'Exa rejected the server key.', 402: 'The Exa account needs credits.', 429: 'Exa is rate limiting requests. Wait a moment and try again.' };

// One proxied search. Returns [body, status]. `callJev(request)` resolves to Jev's JSON or
// rejects with an error carrying `status`.
export async function runExa(input, { env, fetcher, model, callJev, readJSON }) {
  const key = String(env.SIGNAL_GARDEN_EXA_API_KEY || env.EXA_API_KEY || '').trim();
  if (key.length < 8) return [{ error: 'Exa search is not configured on this server yet.' }, 503];
  const started = Date.now(), exa_request = exaSearchBody(input.query);
  let results;
  try {
    const r = await fetcher(EXA_ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key }, body: JSON.stringify(exa_request), signal: AbortSignal.timeout(20000), redirect: 'manual' });
    if (!r.ok) { await r.body?.cancel().catch(() => {}); return [{ error: EXA_ERRORS[r.status] || 'Exa could not complete the search. Please try again.' }, r.status === 429 ? 429 : 502]; }
    results = cleanResults(await readJSON(r));
  } catch (error) {
    console.warn(JSON.stringify({ event: 'exa_search_failed', name: error?.name, message: String(error?.message || '').slice(0, 120) }));
    return [{ error: 'Exa search timed out or could not be read. Please try again.' }, 502];
  }
  const exa_ms = Date.now() - started;
  const jev_request = jevRequest(model, input.query, results, input.questions);
  let jev = null, jev_response = null;
  if (jev_request) {
    try {
      const data = await callJev(jev_request);
      jev_response = { model: typeof data?.model === 'string' ? data.model : model, answers: data?.answers ?? null };
      jev = { answers: data?.answers };
    } catch (error) {
      console.warn(JSON.stringify({ event: 'exa_jev_failed', status: error?.status ?? null, message: String(error?.message || '').slice(0, 120) }));
      jev = { error: error?.status || 'timeout' };
    }
  }
  const decisions = attachDecisions(jev_request, jev);
  if (decisions.error === 'bad_answer') jev_response = null;
  return [{ results, decisions, exa_request, jev_request, jev_response, exa_ms, jev_ms: jev_request ? Date.now() - started - exa_ms : 0, total_ms: Date.now() - started }];
}

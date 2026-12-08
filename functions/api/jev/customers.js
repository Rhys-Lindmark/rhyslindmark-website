// POST /api/jev/customers — the live Jev call behind each customer demo
// (/jev/demos/elise, parallel, treg, pydantic, devrel, bio) and the pattern demos
// (/jev/demos/patterns/*). The questions are built
// on the server (_lib/customer-demos.js); the page sends only the inputs.
//
// The demos sit behind the /jev login, so a call needs a logged-in /jev viewer
// (or the signed human cookie another Jev demo already issued), then a small
// reservation against the shared lifetime budget, like every other Jev demo.
//
// The response echoes the exact request sent to Jev (minus the key) and Jev's
// answers, so the page can show request -> response -> what code decided.
import { MODEL, reserve, clientIdentity, humanCookieExpiry } from '../../_lib/jev-access.js';
import { loadKey } from '../../_lib/jev-key.js';
import { databaseFor } from '../../_lib/jev-database.js';
import { isJevViewer } from '../../_lib/jev-view.js';
import { DEMOS, ERRORS, buildRequest, readNouls } from '../../_lib/customer-demos.js';

const ENDPOINT = 'https://api.typesafe.ai/v1/systemone';
// These requests are small (a few thousand characters at most), so each reserves
// a tenth of the default one-cent reservation; that is still ~10x the largest charge.
const RESERVATION_MICROS = 1000;
// The batching pattern makes many small calls on purpose (the one-question-per-call
// half asks ~37 per run). Its largest request (a 1,200-character email and 100
// topic Nouls) is ~3,500 input tokens, about 150 micros, so it reserves 400.
const RESERVE = { batching: 400 };

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });
}

async function readJSON(source, limit = 24000) {
  const text = await source.text();
  if (text.length > limit) throw new RangeError('too large');
  return JSON.parse(text);
}

export function createHandler(fetcher = (...args) => fetch(...args)) {
  return async ({ request, env = {} }) => {
    env = { ...env, JEV_DB: databaseFor(env) };
    if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
    if (request.headers.get('Origin') !== 'https://ai.rhyslindmark.com' || new URL(request.url).hostname !== 'ai.rhyslindmark.com') return json({ error: 'Open the demo on this site to run it.' }, 403);
    if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '') || request.headers.has('Content-Encoding')) return json({ error: 'Send uncompressed JSON.' }, 415);
    let body;
    try { body = await readJSON(request); } catch (e) { return json({ error: e instanceof RangeError ? 'Input is too large.' : 'Invalid JSON.' }, e instanceof RangeError ? 413 : 400); }
    if (!DEMOS.includes(body?.demo)) return json({ error: `Unknown demo. Use one of: ${DEMOS.join(', ')}.` }, 400);
    const upstream = buildRequest(body, MODEL);
    if (!upstream) return json({ error: ERRORS[body.demo] }, 400);

    const ip = request.headers.get('CF-Connecting-IP');
    if (!ip || ip.length > 45) return json({ error: 'Log in to /jev to run this demo.', needs_human: true }, 403);
    if (env.JEV_ENABLED !== '1' || !env.JEV_KEY_SECRET || !env.JEV_DB) return json({ error: 'The demo is temporarily unavailable.' }, 503);
    let apiKey, stage = 'load_key';
    try {
      apiKey = await loadKey(env);
      if (typeof apiKey !== 'string' || !/^[\x21-\x7e]{8,512}$/.test(apiKey)) return json({ error: 'The demo is temporarily unavailable.' }, 503);
      stage = 'check_viewer';
      const allowed = (await isJevViewer(request, env)) || (await humanCookieExpiry(request.headers.get('Cookie'), env.JEV_KEY_SECRET));
      if (!allowed) return json({ error: 'Log in to /jev to run this demo.', needs_human: true }, 403);
      stage = 'reserve_allowance';
      const limited = await reserve(env.JEV_DB, await clientIdentity(ip, env.JEV_KEY_SECRET), Date.now(), RESERVE[body.demo] ?? RESERVATION_MICROS);
      if (limited) return json({ error: limited }, 429);
    } catch (e) {
      console.error(JSON.stringify({ event: 'customer_demo_access_failure', stage, name: e?.name, message: String(e?.message || '').slice(0, 200) }));
      return json({ error: 'Usage limits could not be checked. Please try again.' }, 503);
    }

    const started = Date.now();
    let data;
    try {
      const r = await fetcher(ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(upstream), signal: AbortSignal.timeout(20000), redirect: 'manual' });
      if (!r.ok) {
        await r.body?.cancel().catch(() => {});
        const messages = { 402: 'Jev is paused: its usage allowance has been reached.', 429: 'Jev is busy. Wait a moment and try again.' };
        return json({ error: messages[r.status] || 'Jev could not answer. Please try again.', status: r.status }, r.status === 429 ? 429 : 502);
      }
      data = await readJSON(r, 200000);
    } catch (e) {
      return json({ error: 'Jev could not be reached or timed out. Please try again.' }, 502);
    }
    const elapsed_ms = Date.now() - started;
    // A failed or partial answer is an error, never a "no".
    const answers = readNouls(upstream, data);
    if (!answers) return json({ error: 'Jev returned an unexpected response. Please try again.' }, 502);
    const model = typeof data.model === 'string' ? data.model : MODEL;
    const usage = data.usage && typeof data.usage === 'object' ? data.usage : undefined;
    return json({ model, answers, elapsed_ms, request: upstream, response: { model, answers: Object.fromEntries(Object.entries(answers).map(([k, p]) => [k, typeof p === 'number' ? { type: 'noul', noul: p } : { type: 'choice', ...p }])), ...(usage ? { usage } : {}) } });
  };
}

export const onRequest = createHandler();

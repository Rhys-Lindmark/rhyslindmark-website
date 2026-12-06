// POST /api/jev/draft — Jev Draft (/jev/demos/draft): Jev reads a Magic draft
// screenshot, code picks a card.
//   { image: <base64 jpeg>, set?: 'TRK' }
//
// Three Jev requests: read (the screen, one Noul per card in the set: in the
// pack? in the picked pile?), then judge (rules text: removal? synergy?) and
// boxes (where each pack card is) in parallel. Code picks with 17lands win
// rates. The questions and the pick table are in _lib/jev-draft.js, a copy of
// draft/draft.js in the jev repo (edit there, run `node draft/sync.mjs`).
//
// Behind the /jev login like the customer demos: a logged-in /jev viewer or the
// signed human cookie, then a reservation against the shared lifetime budget.
import { reserve, clientIdentity, humanCookieExpiry } from '../../_lib/jev-access.js';
import { loadKey } from '../../_lib/jev-key.js';
import { databaseFor } from '../../_lib/jev-database.js';
import { isJevViewer } from '../../_lib/jev-view.js';
import { ENDPOINT, VERSION, DEFAULT_SET, loadSet, buildRead, readRead, isDraftScreen, buildJudge, readJudge, buildBoxes, readBoxes, pick } from '../../_lib/jev-draft.js';

// A read is ~29,000 tokens ($0.0012); judge and boxes add ~$0.0003. Reserve 3x.
const RESERVATION_MICROS = 5000;
const MAX_IMAGE_BASE64 = 2_000_000;
const SET_SECONDS = 6 * 3600;
const SETS = ['TRK'];

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });
}

const defaultCache = () => (typeof caches !== 'undefined' ? caches.default : null);

// 17lands ratings + Scryfall rules text, cached per set for 6 hours.
async function cachedSet(code, fetcher, cache) {
  const key = new Request(`https://ai.rhyslindmark.com/__cache/jev-draft/${VERSION}/${code}`);
  const hit = cache && await cache.match(key).catch(() => null);
  if (hit) return hit.json();
  const set = await loadSet(code, fetcher, { userAgent: 'JevDraftDemo/1.0 (ai.rhyslindmark.com/jev/demos/draft)' });
  if (cache) await cache.put(key, new Response(JSON.stringify(set), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${SET_SECONDS}` } })).catch(() => {});
  return set;
}

// The read request has ~670 questions; the page shows the first few and a count.
const preview = (body, ref) => {
  const ids = Object.keys(body.questions);
  const shown = ids.slice(0, 5);
  return { ...body, assets: body.assets ? Object.fromEntries(Object.keys(body.assets).map(k => [k, { type: 'image', format: 'jpg', data_base64: '<the screenshot>' }])) : undefined,
    questions: Object.fromEntries(shown.map(id => [id, body.questions[id]])), ...(ids.length > shown.length ? { more_questions: ids.length - shown.length } : {}) };
};

export function createHandler(fetcher = (...args) => fetch(...args), getCache = defaultCache) {
  return async ({ request, env = {} }) => {
    env = { ...env, JEV_DB: databaseFor(env) };
    if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
    if (request.headers.get('Origin') !== 'https://ai.rhyslindmark.com' || new URL(request.url).hostname !== 'ai.rhyslindmark.com') return json({ error: 'Open the demo on this site to run it.' }, 403);
    if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '') || request.headers.has('Content-Encoding')) return json({ error: 'Send uncompressed JSON.' }, 415);
    let body;
    try {
      const text = await request.text();
      if (text.length > MAX_IMAGE_BASE64 + 2000) return json({ error: 'The screenshot is too large. Send a JPEG under 1.5 MB.' }, 413);
      body = JSON.parse(text);
    } catch { return json({ error: 'Invalid JSON.' }, 400); }
    const code = body?.set ?? DEFAULT_SET;
    if (!SETS.includes(code)) return json({ error: `Jev Draft knows these sets: ${SETS.join(', ')}.` }, 400);
    if (typeof body.image !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.image) || body.image.length < 1000) return json({ error: 'Send a screenshot as a base64 JPEG.' }, 400);
    if (!body.image.startsWith('/9j/')) return json({ error: 'Send the screenshot as a JPEG.' }, 400);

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
      const limited = await reserve(env.JEV_DB, await clientIdentity(ip, env.JEV_KEY_SECRET), Date.now(), RESERVATION_MICROS);
      if (limited) return json({ error: limited }, 429);
    } catch (e) {
      console.error(JSON.stringify({ event: 'jev_draft_access_failure', stage, name: e?.name, message: String(e?.message || '').slice(0, 200) }));
      return json({ error: 'Usage limits could not be checked. Please try again.' }, 503);
    }

    let set;
    try { set = await cachedSet(code, fetcher, getCache()); }
    catch (e) { return json({ error: '17lands or Scryfall could not be reached. Try again in a moment.' }, 502); }

    const messages = { 402: 'Jev is paused: its usage allowance has been reached.', 429: 'Jev is busy. Wait a moment and try again.' };
    const ask = async upstream => {
      const t0 = Date.now();
      const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
      if (upstream.assets || Object.values(upstream.questions).some(q => q.type === 'box')) headers['TypeSafe-Danger-Zone-Images'] = 'true';
      const r = await fetcher(ENDPOINT, { method: 'POST', headers, body: JSON.stringify(upstream), signal: AbortSignal.timeout(20000), redirect: 'manual' });
      if (!r.ok) { await r.body?.cancel().catch(() => {}); throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status }); }
      return { data: await r.json(), ms: Date.now() - t0 };
    };

    const ref = `screen-${crypto.randomUUID()}`;
    const asset = { type: 'image', format: 'jpg', data_base64: body.image };
    const started = Date.now();
    // A failed or partial answer is an error, never a "no".
    try {
      const readBody = buildRead(set, ref, asset);
      const r1 = await ask(readBody);
      const read = readRead(r1.data, set);
      const out = { set: { code: set.code, cards: set.cards.length, with_gih: set.stats.withGih, average_gih: set.stats.gih }, is_draft: read.is_draft, unsure: read.unsure, ms: { read: r1.ms } };
      out.requests = { read: preview(readBody) };
      // Not a pick on screen (gameplay, a menu): what Jev read, and no pick.
      if (!isDraftScreen(read)) return json({ ...out, draft: false, pack: read.pack.map(x => ({ name: x.card.name, p: x.p })), pool: [], pick: null, cost: read.usage.cost, tokens: read.usage.tokens, elapsed_ms: Date.now() - started });
      const judgeBody = buildJudge(read.pack, read.pool), boxBody = buildBoxes(read.pack, ref, asset);
      const [r2, r3] = await Promise.all([ask(judgeBody), ask(boxBody)]);
      const judge = readJudge(r2.data, read.pack, read.pool), boxes = readBoxes(r3.data, read.pack);
      const result = pick(set, read.pack, read.pool, judge, boxes.boxes);
      const slim = c => ({ name: c.name, colors: c.colors, rarity: c.rarity, types: c.types, cost: c.cost, img: c.img });
      return json({
        ...out, draft: true,
        pack: read.pack.map(x => ({ ...slim(x.card), p: x.p, box: boxes.boxes[x.card.i] || null })),
        pool: read.pool.map(x => ({ ...slim(x.card), p: x.p, removal: judge.pool_removal[x.card.i] })),
        pick: {
          picks_made: result.picks_made, commitment: result.commitment, lane: result.lane, removal_in_pile: result.removal_in_pile, dropped: result.dropped,
          rows: result.rows.map(r => ({ name: r.card.name, score: r.score, terms: r.terms, unsure: r.unsure, removal: r.removal, synergy: r.synergy, power_source: r.power.source })),
          choice: result.pick?.card.name, data_top: result.data_top?.card.name,
        },
        requests: { ...out.requests, judge: judgeBody, boxes: preview(boxBody) },
        ms: { ...out.ms, judge: r2.ms, boxes: r3.ms },
        tokens: read.usage.tokens + judge.usage.tokens + boxes.usage.tokens,
        cost: read.usage.cost + judge.usage.cost + boxes.usage.cost,
        elapsed_ms: Date.now() - started,
      });
    } catch (e) {
      if (e.status) return json({ error: messages[e.status] || 'Jev could not answer. Please try again.', status: e.status }, e.status === 429 ? 429 : 502);
      if (e.name === 'TimeoutError') return json({ error: 'Jev timed out. A timeout is an error, not a no.' }, 502);
      return json({ error: `Jev returned an unexpected response (${String(e.message).slice(0, 120)}). Please try again.` }, 502);
    }
  };
}

export const onRequest = createHandler();

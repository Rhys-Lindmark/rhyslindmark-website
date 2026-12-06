// POST /api/jev/tru — Tru (/jev/demos/tru): Jev reads every sentence of any
// web page, plus a few questions about the page as a whole.
//   { url }                    -> the server fetches the page and reads it
//   { text, title?, url? }     -> pasted text (for pages servers can't fetch)
// Answers are cached per page text for 30 days.
//
// The page sits behind the /jev login, so a call needs a logged-in /jev viewer
// (or the signed human cookie another Jev demo issued), then a reservation
// against the shared lifetime budget, like the other customer demos.
import { reserve, clientIdentity, humanCookieExpiry } from '../../_lib/jev-access.js';
import { loadKey } from '../../_lib/jev-key.js';
import { databaseFor } from '../../_lib/jev-database.js';
import { isJevViewer } from '../../_lib/jev-view.js';
import {
  ENDPOINT, MIN_TEXT, MAX_PASTE, PAGE_RESERVATION_MICROS, FetchError,
  validUrl, fetchPage, pastedPage, about, sentenceRequests, sentenceReservation, readSentenceAnswers,
  pageRequest, readPageAnswers, cacheKey,
} from '../../_lib/tru.js';

const CACHE_SECONDS = 30 * 86400;

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });
}

async function readJSON(request, limit) {
  const text = await request.text();
  if (text.length > limit) throw new RangeError('too large');
  return JSON.parse(text);
}

const defaultCache = () => (typeof caches !== 'undefined' ? caches.default : null);

export function createHandler(fetcher = (...args) => fetch(...args), getCache = defaultCache) {
  return async ({ request, env = {} }) => {
    env = { ...env, JEV_DB: databaseFor(env) };
    if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
    if (request.headers.get('Origin') !== 'https://ai.rhyslindmark.com' || new URL(request.url).hostname !== 'ai.rhyslindmark.com') return json({ error: 'Open Tru on this site to run it.' }, 403);
    if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '') || request.headers.has('Content-Encoding')) return json({ error: 'Send uncompressed JSON.' }, 415);
    let body;
    try { body = await readJSON(request, MAX_PASTE * 2 + 8192); } catch (e) { return json({ error: e instanceof RangeError ? 'That’s too much text: Tru reads up to 80,000 characters.' : 'Invalid JSON.' }, e instanceof RangeError ? 413 : 400); }

    // Who may ask, checked before the server fetches anything for them.
    const ip = request.headers.get('CF-Connecting-IP');
    if (!ip || ip.length > 45) return json({ error: 'Log in to /jev to run Tru.', needs_login: true }, 403);
    if (env.JEV_ENABLED !== '1' || !env.JEV_KEY_SECRET || !env.JEV_DB) return json({ error: 'Tru is temporarily unavailable.' }, 503);
    let allowed;
    try { allowed = (await isJevViewer(request, env)) || (await humanCookieExpiry(request.headers.get('Cookie'), env.JEV_KEY_SECRET)); }
    catch { allowed = false; }
    if (!allowed) return json({ error: 'Log in to /jev to run Tru.', needs_login: true }, 403);

    let page;
    if (typeof body?.text === 'string') {
      if (body.text.length > MAX_PASTE) return json({ error: 'That’s too much text: Tru reads up to 80,000 characters.' }, 413);
      page = await pastedPage(body);
    } else {
      const u = validUrl(body?.url);
      if (!u) return json({ error: 'Send a link to a public web page (http or https).' }, 400);
      try { page = await fetchPage(u, fetcher); }
      catch (e) {
        if (e instanceof FetchError) return json({ error: e.message, can_paste: e.status === 422 || e.status === 415 }, e.status >= 400 && e.status < 600 ? e.status : 502);
        return json({ error: 'The page could not be read.', can_paste: true }, 502);
      }
    }
    if (page.text.length < MIN_TEXT) return json({ error: 'Tru found too little prose on that page to check. If it’s there in your browser, paste the text instead.', too_short: true, can_paste: true, title: page.title }, 422);

    const cache = getCache();
    const key = new Request(cacheKey(page));
    if (cache) {
      const hit = await cache.match(key).catch(() => null);
      if (hit) return json({ ...(await hit.json()), cached: true });
    }

    const sentences = sentenceRequests(page, about(page));
    if (!sentences.requests.length || !sentences.split.sentences.some(s => s.full)) return json({ error: 'Tru found no full sentences to check on that page.', too_short: true, can_paste: true }, 422);

    let apiKey, stage = 'load_key';
    try {
      apiKey = await loadKey(env);
      if (typeof apiKey !== 'string' || !/^[\x21-\x7e]{8,512}$/.test(apiKey)) return json({ error: 'Tru is temporarily unavailable.' }, 503);
      stage = 'reserve_allowance';
      const limited = await reserve(env.JEV_DB, await clientIdentity(ip, env.JEV_KEY_SECRET), Date.now(), sentenceReservation(sentences.requests) + PAGE_RESERVATION_MICROS);
      if (limited) return json({ error: limited }, 429);
    } catch (e) {
      console.error(JSON.stringify({ event: 'tru_access_failure', stage, name: e?.name, message: String(e?.message || '').slice(0, 200) }));
      return json({ error: 'Usage limits could not be checked. Please try again.' }, 503);
    }

    const messages = { 402: 'Jev is paused: its usage allowance has been reached.', 429: 'Jev is busy. Wait a moment and try again.' };
    const ask = async (b, attempt = 0) => {
      const res = await fetcher(ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(b), signal: AbortSignal.timeout(25000), redirect: 'manual' });
      if (res.ok) return res.json();
      await res.body?.cancel().catch(() => {});
      if (attempt === 0 && (res.status === 429 || res.status >= 500)) { await new Promise(ok => setTimeout(ok, 1000)); return ask(b, 1); }
      throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
    };

    const started = Date.now();
    // The page questions run beside the sentences; sentences go four at a time.
    const whole = ask(pageRequest(page));
    whole.catch(() => {});
    const datas = [];
    let pageData;
    try {
      for (let i = 0; i < sentences.requests.length; i += 4) datas.push(...await Promise.all(sentences.requests.slice(i, i + 4).map(r => ask(r.body))));
      pageData = await whole;
    } catch (e) {
      return json({ error: messages[e.status] || 'Jev could not read every sentence. Please try again.' }, e.status === 429 ? 429 : 502);
    }
    let result;
    try {
      const read = readSentenceAnswers(page, sentences.split, sentences.requests, datas);
      const whole = readPageAnswers(pageData);
      const { sections, sentences: all, truncated } = sentences.split;
      result = {
        id: page.id, url: page.url || null, title: page.title, site: page.site || null, byline: page.byline || null,
        date: page.date || null, journal: page.journal || null, pasted: !!page.pasted,
        sections, truncated,
        // Every piece of text in reading order; full sentences carry their odds.
        sentences: (() => { let k = 0; return all.map(s => ({ section: s.section, paragraph: s.paragraph, text: s.text, p: s.full ? read.p[k++] : null })); })(),
        questions: read.questions, page: { kinds: whole.kinds, yes: whole.yes },
        calls: read.calls + 1, ms: Date.now() - started,
        usage: { tokens: read.usage.tokens + whole.usage.tokens, cost: read.usage.cost + whole.usage.cost },
      };
    } catch (e) {
      return json({ error: `Jev returned an unexpected response (${e.message}). Please try again.` }, 502);
    }
    if (cache) await cache.put(key, new Response(JSON.stringify(result), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` } })).catch(() => {});
    return json({ ...result, cached: false });
  };
}

export const onRequest = createHandler();

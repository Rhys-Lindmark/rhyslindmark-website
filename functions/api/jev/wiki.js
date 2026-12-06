// POST /api/jev/wiki — Jev's odds for one Wikipedia article (/jev/demos/wiki).
// Public: the demo page sits outside the /jev login so a link can be shared.
//
// The client sends only a title. The server fetches the article from
// Wikipedia itself, so the key never reads text a visitor supplied.
//   { title }                 -> the question packs; cached per article revision
//   { title, questions: [...] } -> up to 10 of the reader's own yes/no questions
//   { title, mode: 'sentences' } -> four yes/no questions about every full sentence,
//                                   in parallel requests; cached per revision
//   { title, mode: 'source', sentence } -> follows the sentence's footnotes: fetches
//                                   up to two cited pages and asks Jev whether each
//                                   supports, contradicts or says nothing about it
//
// Cached answers come back with no human check and no cost. Anything that
// calls Jev goes through the same gate as /api/jev: a logged-in /jev viewer,
// the signed human cookie, or a fresh Turnstile token; then a reservation
// against the shared lifetime budget.
import { reserve, clientIdentity, issueHumanCookie, humanCookieExpiry } from '../../_lib/jev-access.js';
import { loadKey } from '../../_lib/jev-key.js';
import { databaseFor } from '../../_lib/jev-database.js';
import { isJevViewer } from '../../_lib/jev-view.js';
import { normalize } from '../../../public/jev/demos/wiki/split.js';
import {
  ENDPOINT, MIN_TEXT, WIKI_RESERVATION_MICROS, MAX_CUSTOM, MAX_CUSTOM_CHARS,
  fetchArticle, packRequest, customRequest, readPackAnswers, readCustomAnswers, validCustom, validTitle, cacheKey,
  sentenceRequests, sentenceReservation, readSentenceAnswers, sentenceCacheKey,
  SOURCE_VERSION, MAX_SOURCES, PRICE_PER_MTOK, validSentence, sourceCacheKey, fetchParsoid, articleProse, locateSentence,
  citesFor, referenceLinks, fetchSource, sourceRequest, readSourceAnswer, closestWording,
} from '../../_lib/wiki-odds.js';

const CACHE_SECONDS = 30 * 86400;

function json(body, status = 200, extra = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...extra } });
}

async function readJSON(request, limit = 8192) {
  const text = await request.text();
  if (text.length > limit) throw new RangeError('too large');
  return JSON.parse(text);
}

const defaultCache = () => (typeof caches !== 'undefined' ? caches.default : null);

export function createHandler(fetcher = (...args) => fetch(...args), getCache = defaultCache) {
  return async ({ request, env = {} }) => {
    env = { ...env, JEV_DB: databaseFor(env) };
    if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
    if (request.headers.get('Origin') !== 'https://ai.rhyslindmark.com' || new URL(request.url).hostname !== 'ai.rhyslindmark.com') return json({ error: 'Open Wiki Odds on this site to run it.' }, 403);
    if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '') || request.headers.has('Content-Encoding')) return json({ error: 'Send uncompressed JSON.' }, 415);
    let body;
    try { body = await readJSON(request); } catch (e) { return json({ error: e instanceof RangeError ? 'Input is too large.' : 'Invalid JSON.' }, e instanceof RangeError ? 413 : 400); }
    if (!validTitle(body?.title)) return json({ error: 'Send the title of a Wikipedia article.' }, 400);
    const custom = validCustom(body.questions);
    if (!custom) return json({ error: `Send up to ${MAX_CUSTOM} questions of up to ${MAX_CUSTOM_CHARS} characters each.` }, 400);
    if (body.mode !== undefined && body.mode !== 'sentences' && body.mode !== 'source') return json({ error: 'Unknown mode.' }, 400);
    const mode = body.mode || (custom.length ? 'custom' : 'packs');
    if (mode === 'source' && !validSentence(body.sentence)) return json({ error: 'Send one full sentence from the article.' }, 400);

    let page;
    try { page = await fetchArticle(body.title.trim(), fetcher); }
    catch (e) { return json({ error: 'Wikipedia could not be reached. Try again in a moment.' }, 502); }
    if (!page) return json({ error: 'Jev only reads Wikipedia articles, and this isn’t one.', not_article: true }, 404);
    if (page.text.length < MIN_TEXT) return json({ error: 'This article is too short for Jev to judge.', too_short: true, title: page.title }, 422);

    const cache = getCache();
    const key = mode === 'packs' ? new Request(cacheKey(page)) : mode === 'sentences' ? new Request(sentenceCacheKey(page))
      : mode === 'source' ? new Request(sourceCacheKey(page, body.sentence)) : null;
    if (key && cache) {
      const hit = await cache.match(key).catch(() => null);
      if (hit) return json({ ...(await hit.json()), cached: true });
    }

    const sentences = mode === 'sentences' ? sentenceRequests(page) : null;
    if (sentences && !sentences.split.sentences.some(s => s.full)) return json({ error: 'This article has no sentences Jev can read.', too_short: true, title: page.title }, 422);

    // Source check, before the human gate: find the sentence and its
    // footnotes. A sentence with no footnote, or only footnotes without a
    // link (books, journals offline), is answered here at no cost.
    let claim = null;
    if (mode === 'source') {
      let html;
      try { html = await fetchParsoid(page.title, fetcher); }
      catch (e) { return json({ error: 'Wikipedia could not be reached. Try again in a moment.' }, 502); }
      const prose = articleProse(html);
      const loc = locateSentence(prose, body.sentence);
      if (!loc) return json({ error: 'That sentence isn’t in the current version of the article.' }, 404);
      const refs = citesFor(prose, loc).map(id => referenceLinks(html, id));
      claim = { title: page.title, paragraph: loc.paragraph, sentence: normalize(body.sentence), refs };
      if (!refs.some(r => r.original || r.archive)) {
        return json({ title: page.title, version: SOURCE_VERSION, cited: refs.length > 0, sources: refs.map(r => sourceRow(r, null, { status: 'no_link' })), usage: { tokens: 0, cost: 0 }, cached: false });
      }
    }

    const ip = request.headers.get('CF-Connecting-IP');
    if (!ip || ip.length > 45) return json({ error: 'Human verification is required.' }, 403);
    if (env.JEV_ENABLED !== '1' || !env.JEV_TURNSTILE_SECRET || !env.JEV_KEY_SECRET || !env.JEV_DB) return json({ error: 'Wiki Odds is temporarily unavailable.' }, 503);
    let apiKey, humanUntil = 0, setCookie = null, stage = 'load_key';
    try {
      apiKey = await loadKey(env);
      if (typeof apiKey !== 'string' || !/^[\x21-\x7e]{8,512}$/.test(apiKey)) return json({ error: 'Wiki Odds is temporarily unavailable.' }, 503);
      stage = 'check_cookie';
      humanUntil = (await isJevViewer(request, env)) ? Date.now() + 3600000 : await humanCookieExpiry(request.headers.get('Cookie'), env.JEV_KEY_SECRET);
      if (!humanUntil) {
        if (typeof body.verification_token !== 'string' || !body.verification_token || body.verification_token.length > 2048) return json({ error: 'Complete the human check.', needs_human: true }, 403);
        stage = 'verify_human';
        const v = await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ secret: env.JEV_TURNSTILE_SECRET, response: body.verification_token, remoteip: ip }),
          signal: AbortSignal.timeout(10000), redirect: 'manual',
        });
        if (!v.ok) return json({ error: 'Human check failed. Please try again.', needs_human: true }, 403);
        const verified = await v.json().catch(() => null);
        if (verified?.success !== true || verified.hostname !== 'ai.rhyslindmark.com' || verified.action !== 'jev_check') return json({ error: 'Human check failed. Please try again.', needs_human: true }, 403);
        setCookie = await issueHumanCookie(env.JEV_KEY_SECRET);
        humanUntil = setCookie.expires;
      }
      stage = 'reserve_allowance';
      const micros = sentences ? sentenceReservation(sentences.requests) : claim ? WIKI_RESERVATION_MICROS * MAX_SOURCES : WIKI_RESERVATION_MICROS;
      const limited = await reserve(env.JEV_DB, await clientIdentity(ip, env.JEV_KEY_SECRET), Date.now(), micros);
      if (limited) return json({ error: limited }, 429, setCookie ? { 'Set-Cookie': setCookie.header } : {});
    } catch (e) {
      console.error(JSON.stringify({ event: 'wiki_odds_access_failure', stage, name: e?.name, message: String(e?.message || '').slice(0, 200) }));
      return json({ error: 'Verification or usage limits could not be checked. Please try again.' }, 503);
    }
    const out = (b, status = 200) => json(status === 200 ? { ...b, human_until: humanUntil } : b, status, setCookie ? { 'Set-Cookie': setCookie.header } : {});

    const messages = { 402: 'Jev is paused: its usage allowance has been reached.', 429: 'Jev is busy. Wait a moment and try again.' };
    const save = async result => {
      if (key && cache) await cache.put(key, new Response(JSON.stringify(result), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` } })).catch(() => {});
    };

    if (sentences) {
      const started = Date.now();
      const ask = async (r, attempt = 0) => {
        const res = await fetcher(ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(r.body), signal: AbortSignal.timeout(25000), redirect: 'manual' });
        if (res.ok) return res.json();
        await res.body?.cancel().catch(() => {});
        if (attempt === 0 && (res.status === 429 || res.status >= 500)) { await new Promise(ok => setTimeout(ok, 1000)); return ask(r, 1); }
        throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
      };
      // Four at a time; one failed request fails the whole reading.
      const datas = [];
      try {
        for (let i = 0; i < sentences.requests.length; i += 4) datas.push(...await Promise.all(sentences.requests.slice(i, i + 4).map(r => ask(r))));
      } catch (e) {
        return out({ error: messages[e.status] || 'Jev could not read every sentence. Please try again.' }, e.status === 429 ? 429 : 502);
      }
      let result;
      try { result = { ...readSentenceAnswers(page, sentences.split, sentences.requests, datas), ms: Date.now() - started }; }
      catch (e) { return out({ error: `Jev returned an unexpected response (${e.message}). Please try again.` }, 502); }
      await save(result);
      return out({ ...result, cached: false });
    }

    if (claim) {
      const started = Date.now();
      const linked = claim.refs.filter(r => r.original || r.archive).slice(0, MAX_SOURCES);
      // The original page first, then the archived copy if the original can't be read.
      // PDFs go through Workers AI's document conversion (no model, no charge).
      const opts = { toMarkdown: env.AI?.toMarkdown ? f => env.AI.toMarkdown(f) : null };
      const read = async r => {
        let src = r.original ? await fetchSource(r.original, fetcher, opts) : { ok: false, reason: 'no link to the original' };
        if (!src.ok && r.archive) { const a = await fetchSource(r.archive, fetcher, opts); if (a.ok) src = { ...a, archived: true }; }
        return src;
      };
      const srcs = await Promise.all(linked.map(read));
      let answers;
      try {
        answers = await Promise.all(srcs.map(async src => {
          if (!src.ok) return null;
          const res = await fetcher(ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(sourceRequest(claim, src)), signal: AbortSignal.timeout(25000), redirect: 'manual' });
          if (!res.ok) { await res.body?.cancel().catch(() => {}); throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status }); }
          return readSourceAnswer(await res.json());
        }));
      } catch (e) {
        // A failed call is an error, never a verdict.
        return out({ error: messages[e.status] || 'Jev could not check the sources. Please try again.' }, e.status === 429 ? 429 : 502);
      }
      const tokens = answers.reduce((n, a) => n + (a?.tokens || 0), 0);
      const sources = linked.map((r, i) => sourceRow(r, srcs[i], answers[i] ? { status: 'checked', ...answers[i] } : { status: 'unreadable', reason: srcs[i].reason }, claim.sentence));
      const result = { title: page.title, version: SOURCE_VERSION, cited: true, sources, more: claim.refs.length - linked.length, usage: { tokens, cost: tokens * PRICE_PER_MTOK / 1e6 }, ms: Date.now() - started };
      // Don't keep a reading where no source could be read: sites come back.
      if (answers.some(Boolean)) await save(result);
      return out({ ...result, cached: false });
    }

    const upstream = mode === 'packs' ? packRequest(page) : customRequest(page, custom);
    const started = Date.now();
    let data;
    try {
      const r = await fetcher(ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(upstream), signal: AbortSignal.timeout(25000), redirect: 'manual' });
      if (!r.ok) {
        await r.body?.cancel().catch(() => {});
        return out({ error: messages[r.status] || 'Jev could not answer. Please try again.' }, r.status === 429 ? 429 : 502);
      }
      data = await r.json();
    } catch (e) {
      return out({ error: 'Jev could not be reached or timed out. Please try again.' }, 502);
    }
    const ms = Date.now() - started;
    // A failed or partial answer is an error, never a "no".
    let result;
    try {
      result = mode === 'packs'
        ? { title: page.title, revid: page.revid, chars: upstream.state.page.text.length, questions: Object.keys(upstream.questions).length, ms, ...readPackAnswers(page, data) }
        : { title: page.title, ms, ...readCustomAnswers(custom, data) };
    } catch (e) {
      return out({ error: `Jev returned an unexpected response (${e.message}). Please try again.` }, 502);
    }
    await save(result);
    return out({ ...result, cached: false });
  };
}

// One footnote as the page shows it.
function sourceRow(ref, src, answer, sentence) {
  const url = src?.ok ? src.url : ref.original || ref.archive;
  let domain = null;
  try { domain = new URL(ref.original || url).hostname.replace(/^www\./, ''); } catch {}
  const { tokens, ...rest } = answer;
  return {
    n: ref.n, label: ref.label, url, domain, archived: !!src?.archived, pdf: !!src?.pdf, document: src?.document || null, ...rest,
    excerpt: src?.ok && sentence ? closestWording(src.text, sentence) : null,
  };
}

export const onRequest = createHandler();

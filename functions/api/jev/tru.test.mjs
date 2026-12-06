import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHandler } from './tru.js';
import { issueHumanCookie } from '../../_lib/jev-access.js';
import { extract, keepProse, validUrl, candidates, plainToText, jatsToHtml } from '../../_lib/tru.js';

function database() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(readFileSync(new URL('../../../jev-schema.sql', import.meta.url), 'utf8'));
  return { raw, prepare(sql) { return { async first() { return raw.prepare(sql).get() || null; }, bind(...v) { return { async first() { return raw.prepare(sql).get(...v) || null; }, async run() { return raw.prepare(sql).run(...v); } }; } }; } };
}
const env = db => ({ JEV_ENABLED: '1', JEV_API_KEY: 'server-only-test-key', JEV_KEY_SECRET: 'salt', JEV_TURNSTILE_SECRET: 'turnstile-secret', JEV_DB: db });
const request = (body, cookie) => new Request('https://ai.rhyslindmark.com/api/jev/tru', { method: 'POST', headers: { Origin: 'https://ai.rhyslindmark.com', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
const human = async () => (await issueHumanCookie('salt')).header.split(';')[0];
const reserved = db => db.raw.prepare('SELECT reserved_micros FROM jev_budget').get().reserved_micros;
const memoryCache = () => { const m = new Map(); return { async match(r) { return m.get(r.url)?.clone(); }, async put(r, res) { m.set(r.url, res.clone()); } }; };

const ARTICLE = `<!doctype html><html><head><title>Ignored tag title</title>
<meta property="og:title" content="Coffee drinkers live longer, study finds">
<meta property="og:site_name" content="The Example Times">
<meta name="author" content="Ada Reporter">
<meta property="article:published_time" content="2026-11-30T10:00:00Z">
<script>var x = "<p>Not prose.</p>";</script><style>p{color:red}</style></head>
<body><nav><ul><li>Home</li><li>World</li></ul></nav>
<header><h1>Site banner</h1></header>
<article><h1>Coffee drinkers live longer, study finds</h1>
<div class="share-tools"><button>Share this article</button></div>
<p>A study of 500,000 adults found that people who drank two to three cups of coffee a day were 12% less likely to die during the study period.</p>
<p>The researchers, writing in the journal <i>Heart</i>, said the link held after adjusting for smoking and diet.</p>
<figure><img src="x.jpg"><figcaption>A cup of coffee. Photo: Someone.</figcaption></figure>
<h2>What it means</h2>
<p>Coffee is clearly the best drink in the world &amp; everyone should have more of it.</p>
<p>Advertisement</p>
<aside><p>Read more: Tea is also fine, says another study of many people.</p></aside>
<h2>References</h2><p>1. Smith J. Coffee and mortality. Heart. 2026.</p>
</article><footer><p>© 2026 The Example Times. All rights reserved.</p></footer></body></html>`;

function fakeWorld({ status = 200, html = ARTICLE, type = 'text/html; charset=utf-8', drop = null } = {}) {
  const calls = { site: 0, jev: 0, bodies: [] };
  const fetcher = async (url, init) => {
    if (url.startsWith('https://challenges.cloudflare.com/')) {
      calls.verify = (calls.verify || 0) + 1;
      const ok = new URLSearchParams(init.body).get('response') === 'good-token';
      return Response.json({ success: ok, hostname: 'ai.rhyslindmark.com', action: 'jev_check' });
    }
    if (url.startsWith('https://api.typesafe.ai/')) {
      calls.jev++;
      assert.equal(init.headers.Authorization, 'Bearer server-only-test-key');
      const body = JSON.parse(init.body);
      calls.bodies.push(body);
      const answers = {};
      for (const [k, q] of Object.entries(body.questions)) {
        if (k === drop) continue;
        if (q.type === 'choice') answers[k] = { probabilities: Object.fromEntries(Object.keys(q.criteria).map((o, i) => [o, i === 0 ? 0.7 : 0.05])) };
        else answers[k] = { noul: k.endsWith('.opinion') && /best drink/.test(q.instructions) ? 0.95 : 0.2 };
      }
      return Response.json({ answers, usage: { input_tokens: 1000 } });
    }
    calls.site++;
    assert.match(init.headers['User-Agent'], /JevTru/);
    return new Response(html, { status, headers: { 'Content-Type': type } });
  };
  return { fetcher, calls };
}

test('extract keeps the story and drops the chrome', () => {
  const page = extract(ARTICLE);
  assert.equal(page.title, 'Coffee drinkers live longer, study finds');
  assert.equal(page.site, 'The Example Times');
  assert.equal(page.byline, 'Ada Reporter');
  const text = keepProse(page.text);
  assert.match(text, /^A study of 500,000 adults/);
  assert.match(text, /== What it means ==/);
  assert.match(text, /best drink in the world & everyone/);
  for (const junk of ['Home', 'Share this', 'Site banner', 'Photo:', 'Advertisement', 'Read more', 'Smith J', 'Not prose', 'rights reserved']) assert.equal(text.includes(junk), false, junk);
});

test('urls: public http(s) only; arXiv links read the full-text HTML first', () => {
  for (const bad of ['ftp://x.com/a', 'http://localhost/x', 'http://127.0.0.1/', 'http://10.0.0.1/', 'https://user:pw@x.com/', 'https://x.com:8080/', 'javascript:alert(1)', 'not a url', 'http://intranet/']) assert.equal(validUrl(bad), null, bad);
  assert.equal(validUrl('https://www.nytimes.com/2024/a.html#top').toString(), 'https://www.nytimes.com/2024/a.html');
  assert.deepEqual(candidates(validUrl('https://arxiv.org/pdf/1706.03762v7')).map(String), ['https://arxiv.org/html/1706.03762v7', 'https://arxiv.org/abs/1706.03762v7']);
  assert.deepEqual(candidates(validUrl('https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7106595/')).map(String), ['https://www.ebi.ac.uk/europepmc/webservices/rest/PMC7106595/fullTextXML', 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7106595/']);
  assert.equal(candidates(validUrl('https://pmc.ncbi.nlm.nih.gov/articles/PMC7106595/'))[0].hostname, 'www.ebi.ac.uk');
  assert.equal(plainToText('# Title\n\nFirst para.\r\n  Second   para. '), '== Title ==\nFirst para.\nSecond para.');
});

test('no human check: nothing is fetched, asked or reserved; a bad token is refused', async () => {
  const db = database(); const { fetcher, calls } = fakeWorld();
  const r = await createHandler(fetcher, () => null)({ request: request({ url: 'https://example.com/coffee' }), env: env(db) });
  assert.equal(r.status, 403); assert.equal((await r.json()).needs_human, true);
  const bad = await createHandler(fetcher, () => null)({ request: request({ url: 'https://example.com/coffee', verification_token: 'bad-token' }), env: env(db) });
  assert.equal(bad.status, 403); assert.equal((await bad.json()).needs_human, true);
  assert.equal(calls.site + calls.jev, 0); assert.equal(reserved(db), 0);
  db.raw.close();
});

test('a good Turnstile token earns the human cookie, and the cookie is enough next time', async () => {
  const db = database(); const { fetcher, calls } = fakeWorld();
  const handler = createHandler(fetcher, () => null);
  const r = await handler({ request: request({ url: 'https://example.com/coffee', verification_token: 'good-token' }), env: env(db) });
  assert.equal(r.status, 200);
  const cookie = r.headers.get('Set-Cookie');
  assert.ok(cookie); assert.ok((await r.json()).human_until > Date.now());
  const again = await handler({ request: request({ url: 'https://example.com/coffee' }, cookie.split(';')[0]), env: env(db) });
  assert.equal(again.status, 200); assert.equal(calls.verify, 1);
  db.raw.close();
});

test('a url: every full sentence answered, the page judged, then cached', async () => {
  const db = database(); const { fetcher, calls } = fakeWorld(); const cache = memoryCache();
  const handler = createHandler(fetcher, () => cache);
  const r = await handler({ request: request({ url: 'https://example.com/coffee' }, await human()), env: env(db) });
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(data.title, 'Coffee drinkers live longer, study finds');
  assert.equal(data.site, 'The Example Times');
  assert.deepEqual(data.questions, ['true', 'disputed', 'evidence', 'opinion']);
  assert.equal(data.sentences.filter(s => s.p).length, 3);
  const best = data.sentences.find(s => /best drink/.test(s.text));
  assert.equal(best.p[3], 95);
  assert.equal(data.page.kinds[0][0], 'news_report');
  assert.equal(typeof data.page.yes.overclaims, 'number');
  assert.equal(calls.jev, 2); // one sentence request, one page request
  assert.equal(calls.bodies.find(b => b.state.article).state.article.site, 'The Example Times');
  assert.equal(JSON.stringify(data).includes('server-only-test-key'), false);
  assert.ok(reserved(db) > 0);
  const again = await (await handler({ request: request({ url: 'https://example.com/coffee' }, await human()), env: env(db) })).json();
  assert.equal(again.cached, true); assert.equal(calls.jev, 2);
  db.raw.close();
});

test('a site that blocks servers says to paste; pasted text is read', async () => {
  const db = database();
  const blocked = fakeWorld({ status: 403 });
  const r = await createHandler(blocked.fetcher, () => null)({ request: request({ url: 'https://www.nytimes.com/2026/a.html' }, await human()), env: env(db) });
  assert.equal(r.status, 422);
  const err = await r.json();
  assert.equal(err.can_paste, true); assert.match(err.error, /Paste the text/);
  assert.equal(blocked.calls.jev, 0);

  const ok = fakeWorld();
  const text = 'Coffee drinkers live longer\n\nA study of 500,000 adults found that people who drank two to three cups of coffee a day were 12% less likely to die. The researchers said the link held after adjusting for smoking and diet. Coffee is clearly the best drink in the world and everyone should have more of it. Nobody disputes that water is wet in ordinary use.';
  const p = await createHandler(ok.fetcher, () => null)({ request: request({ text, url: 'https://www.nytimes.com/2026/a.html' }, await human()), env: env(db) });
  assert.equal(p.status, 200);
  const data = await p.json();
  assert.equal(data.title, 'Coffee drinkers live longer'); assert.equal(data.pasted, true); assert.equal(data.site, 'nytimes.com');
  assert.equal(ok.calls.site, 0);
  db.raw.close();
});

test('pdfs and bot checks are refused with a reason; a missing answer is an error', async () => {
  const db = database();
  const pdf = fakeWorld({ type: 'application/pdf' });
  assert.equal((await createHandler(pdf.fetcher, () => null)({ request: request({ url: 'https://example.com/a.pdf' }, await human()), env: env(db) })).status, 415);
  const bot = fakeWorld({ html: '<html><head><title>Just a moment...</title></head><body>Checking your browser.</body></html>' });
  const b = await createHandler(bot.fetcher, () => null)({ request: request({ url: 'https://example.com/a' }, await human()), env: env(db) });
  assert.equal(b.status, 422); assert.match((await b.json()).error, /bot check/);
  const missing = fakeWorld({ drop: 'overclaims' });
  assert.equal((await createHandler(missing.fetcher, () => null)({ request: request({ url: 'https://example.com/coffee' }, await human()), env: env(db) })).status, 502);
  db.raw.close();
});

test('journal XML (JATS) becomes a page: title, authors, sections; figures and citations go', () => {
  const xml = `<article><front><journal-meta><journal-title-group><journal-title>Heart</journal-title></journal-title-group></journal-meta><article-meta>
    <title-group><article-title>Coffee and <italic>mortality</italic></article-title></title-group>
    <contrib-group><contrib contrib-type="author"><name><surname>Smith</surname><given-names>Jo</given-names></name></contrib></contrib-group>
    <pub-date><year>2026</year></pub-date><abstract><p>We followed 500,000 adults for ten years to study coffee and death.</p></abstract></article-meta></front>
    <body><sec><title>Results</title><p>Drinking two cups a day was linked to a 12% lower risk of death <xref ref-type="bibr" rid="B1">[1]</xref>.</p>
    <fig id="F1"><label>Figure 1</label><caption><p>Risk by cups per day, a figure caption sentence.</p></caption></fig></sec></body>
    <back><ref-list><ref><mixed-citation>Smith J. An older paper about tea and other drinks.</mixed-citation></ref></ref-list></back></article>`;
  const page = extract(jatsToHtml(xml));
  assert.equal(page.title, 'Coffee and mortality');
  assert.equal(page.byline, 'Jo Smith'); assert.equal(page.journal, 'Heart'); assert.equal(page.date, '2026');
  const text = keepProse(page.text);
  assert.match(text, /We followed 500,000 adults/);
  assert.match(text, /== Results ==\nDrinking two cups a day was linked to a 12% lower risk of death\./);
  for (const junk of ['[1]', 'Figure 1', 'caption sentence', 'older paper']) assert.equal(text.includes(junk), false, junk);
});

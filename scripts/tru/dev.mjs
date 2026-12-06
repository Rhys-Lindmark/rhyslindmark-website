// Local Tru: the real /api/jev/tru handler and the real page fetching.
// With TYPESAFE_API_KEY it asks live Jev; without one, a stand-in answers
// every question with made-up odds, so the page can be built and checked
// for free. The /jev login is skipped: the server adds a signed human cookie.
//
//   [TYPESAFE_API_KEY=...] node scripts/tru/dev.mjs   # http://localhost:8840/jev/demos/tru/
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHandler } from '../../functions/api/jev/tru.js';
import { issueHumanCookie } from '../../functions/_lib/jev-access.js';

const PORT = Number(process.env.PORT) || 8840;
const PUBLIC = new URL('../../public/', import.meta.url);
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png' };
const KEY = process.env.TYPESAFE_API_KEY;

const raw = new DatabaseSync(':memory:');
raw.exec(readFileSync(new URL('../../jev-schema.sql', import.meta.url), 'utf8'));
const db = { prepare: sql => ({ first: async () => raw.prepare(sql).get() || null, bind: (...v) => ({ first: async () => raw.prepare(sql).get(...v) || null, run: async () => raw.prepare(sql).run(...v) }) }) };
const env = { JEV_ENABLED: '1', JEV_API_KEY: KEY || 'fake-local-key', JEV_KEY_SECRET: 'local-dev-secret', JEV_TURNSTILE_SECRET: 'local', JEV_DB: db };

// Made-up odds, the same every time for the same question.
const seeded = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return ((h >>> 0) % 1000) / 1000; };
async function fakeJev(body) {
  const answers = {};
  for (const [k, q] of Object.entries(body.questions)) {
    const r = seeded(q.instructions + k);
    if (q.type === 'choice') { const keys = Object.keys(q.criteria); answers[k] = { probabilities: Object.fromEntries(keys.map((o, i) => [o, i === Math.floor(r * keys.length) ? 0.7 : 0.3 / (keys.length - 1)])) }; }
    else answers[k] = { noul: k.endsWith('.true') ? 0.55 + r * 0.45 : r ** 2 };
  }
  return Response.json({ answers, usage: { input_tokens: Math.round(JSON.stringify(body).length / 4.3) } });
}
const fetcher = (url, init) => (!KEY && url.startsWith('https://api.typesafe.ai/') ? fakeJev(JSON.parse(init.body)) : fetch(url, init));

const memory = new Map();
const cache = { async match(r) { return memory.get(r.url)?.clone(); }, async put(r, res) { memory.set(r.url, res.clone()); } };
const tru = createHandler(fetcher, () => cache);
const cookie = (await issueHumanCookie(env.JEV_KEY_SECRET)).header.split(';')[0];

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  let response;
  if (url.pathname === '/api/jev/tru') {
    const chunks = []; for await (const c of req) chunks.push(c);
    const request = new Request('https://ai.rhyslindmark.com/api/jev/tru', {
      method: req.method, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
      headers: { 'Content-Type': req.headers['content-type'] || '', Origin: 'https://ai.rhyslindmark.com', 'CF-Connecting-IP': '127.0.0.1', Cookie: cookie },
    });
    response = await tru({ request, env });
    const t = JSON.parse(await response.clone().text());
    console.log(`api ${response.status} ${t.title || ''} ${t.cached ? 'cached' : ''} ${t.error || ''}`);
  } else if (url.pathname.startsWith('/jev/')) {
    let path = url.pathname;
    if (path.endsWith('/')) path += 'index.html';
    try { response = new Response(await readFile(new URL('.' + path, PUBLIC)), { headers: { 'Content-Type': TYPES[path.split('.').pop()] || 'application/octet-stream' } }); }
    catch { response = new Response('Not found', { status: 404 }); }
  } else {
    response = new Response(null, { status: 302, headers: { Location: '/jev/demos/tru/' } });
  }
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(PORT, () => console.log(`Tru on http://localhost:${PORT}/jev/demos/tru/ (${KEY ? 'live Jev' : 'made-up odds'})`));

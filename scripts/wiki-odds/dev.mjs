// Local Wiki Odds: the real page routing (serveWikiOdds from the middleware)
// and the real /api/jev/wiki handler, with live Wikipedia and live Jev.
// Only the human check is skipped: the server adds a signed human cookie.
//
//   TYPESAFE_API_KEY=... node scripts/wiki-odds/dev.mjs   # http://localhost:8830/jev/demos/wiki
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { serveWikiOdds } from '../../functions/_middleware.js';
import { createHandler } from '../../functions/api/jev/wiki.js';
import { issueHumanCookie } from '../../functions/_lib/jev-access.js';

const PORT = Number(process.env.PORT) || 8830;
const PUBLIC = new URL('../../public/', import.meta.url);
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png' };

const raw = new DatabaseSync(':memory:');
raw.exec(readFileSync(new URL('../../jev-schema.sql', import.meta.url), 'utf8'));
const db = { prepare: sql => ({ first: async () => raw.prepare(sql).get() || null, bind: (...v) => ({ first: async () => raw.prepare(sql).get(...v) || null, run: async () => raw.prepare(sql).run(...v) }) }) };
const env = {
  JEV_ENABLED: '1', JEV_API_KEY: process.env.TYPESAFE_API_KEY, JEV_TURNSTILE_SECRET: 'local', JEV_KEY_SECRET: 'local-dev-secret', JEV_DB: db,
  ASSETS: {
    async fetch(req) {
      let path = new URL(req.url).pathname;
      if (path.endsWith('/')) path += 'index.html';
      try { return new Response(await readFile(new URL('.' + path, PUBLIC)), { headers: { 'Content-Type': TYPES[path.split('.').pop()] || 'application/octet-stream' } }); }
      catch { return new Response('Not found', { status: 404 }); }
    },
  },
};
if (!env.JEV_API_KEY) throw new Error('Set TYPESAFE_API_KEY');
const memory = new Map();
const cache = { async match(r) { return memory.get(r.url)?.clone(); }, async put(r, res) { memory.set(r.url, res.clone()); } };
const wiki = createHandler(undefined, () => cache);
const cookie = (await issueHumanCookie(env.JEV_KEY_SECRET)).header.split(';')[0];

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  let response;
  if (url.pathname === '/api/jev/wiki') {
    const chunks = []; for await (const c of req) chunks.push(c);
    const request = new Request('https://ai.rhyslindmark.com/api/jev/wiki', {
      method: req.method, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
      headers: { 'Content-Type': req.headers['content-type'] || '', Origin: 'https://ai.rhyslindmark.com', 'CF-Connecting-IP': '127.0.0.1', Cookie: cookie },
    });
    response = await wiki({ request, env });
    const t0 = JSON.parse(await response.clone().text());
    console.log(`api ${response.status} ${t0.title || ''} ${t0.cached ? 'cached' : ''} ${t0.error || ''}`);
  } else if (url.pathname === '/jev/demos/wiki' || url.pathname.startsWith('/jev/demos/wiki/')) {
    response = await serveWikiOdds({ request: new Request(url, { method: req.method }), env }, url);
  } else {
    response = new Response(null, { status: 302, headers: { Location: '/jev/demos/wiki' } });
  }
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(PORT, () => console.log(`Wiki Odds on http://localhost:${PORT}/jev/demos/wiki`));

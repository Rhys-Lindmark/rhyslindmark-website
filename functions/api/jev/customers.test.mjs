import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHandler } from './customers.js';
import { issueHumanCookie } from '../../_lib/jev-access.js';
import { buildRequest, TREG_SOURCES, TOOLSETS, FOCUS_ON_TASK, FOCUS_DISTRACTIONS } from '../../_lib/customer-demos.js';

function database() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(readFileSync(new URL('../../../jev-schema.sql', import.meta.url), 'utf8'));
  return { raw, prepare(sql) { return { async first() { return raw.prepare(sql).get() || null; }, bind(...v) { return { async first() { return raw.prepare(sql).get(...v) || null; }, async run() { return raw.prepare(sql).run(...v); } }; } }; } };
}
const env = db => ({ JEV_ENABLED: '1', JEV_API_KEY: 'server-only-test-key', JEV_KEY_SECRET: 'salt', JEV_DB: db });
const request = (body, cookie) => new Request('https://ai.rhyslindmark.com/api/jev/customers', { method: 'POST', headers: { Origin: 'https://ai.rhyslindmark.com', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
const human = async () => (await issueHumanCookie('salt')).header.split(';')[0];
const reserved = db => db.raw.prepare('SELECT reserved_micros FROM jev_budget').get().reserved_micros;

function fakeJev({ drop = null } = {}) {
  const calls = { n: 0, bodies: [] };
  const fetcher = async (url, init) => {
    calls.n++;
    assert.equal(init.headers.Authorization, 'Bearer server-only-test-key');
    const body = JSON.parse(init.body);
    calls.bodies.push(body);
    const answers = Object.fromEntries(Object.keys(body.questions).filter(k => k !== drop).map((k, i) => [k, { type: 'noul', noul: (i % 10) / 10 }]));
    return Response.json({ model: 'jev-1.14.0', answers });
  };
  return { fetcher, calls };
}

const ELISE = { demo: 'elise', now: 'is there anywhere to park', speaker: 'renter', room: 'kitchen', open: ['parking', 'pets'] };

test('no login, no Jev call and no reservation', async () => {
  const db = database(); const { fetcher, calls } = fakeJev();
  const r = await createHandler(fetcher)({ request: request(ELISE), env: env(db) });
  assert.equal(r.status, 403); assert.equal((await r.json()).needs_human, true);
  assert.equal(calls.n, 0); assert.equal(reserved(db), 0);
  db.raw.close();
});

test('a logged-in call echoes the exact request and every answer, and reserves $0.001', async () => {
  const db = database(); const { fetcher, calls } = fakeJev();
  const r = await createHandler(fetcher)({ request: request(ELISE, await human()), env: env(db) });
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.deepEqual(Object.keys(data.answers), ['objection', 'positive', 'issue', 'pref_parking', 'pref_pets']);
  assert.deepEqual(data.request, calls.bodies[0]);
  assert.equal(data.request.state.now, 'renter: is there anywhere to park');
  assert.equal(JSON.stringify(data).includes('server-only-test-key'), false);
  assert.equal(reserved(db), 1000);
  db.raw.close();
});

test('a missing answer is an error, never a no', async () => {
  const db = database(); const { fetcher } = fakeJev({ drop: 'pref_pets' });
  const r = await createHandler(fetcher)({ request: request(ELISE, await human()), env: env(db) });
  assert.equal(r.status, 502);
  db.raw.close();
});

test('invalid input is refused before any call', async () => {
  const db = database(); const { fetcher, calls } = fakeJev();
  for (const body of [{ demo: 'nope' }, { ...ELISE, open: ['salary'] }, { demo: 'parallel', claim: 'x', sources: [] }, { demo: 'browser', step: 'open cart', elements: [{ id: 'Bad Id', role: 'button', text: 'Cart' }] }]) {
    const r = await createHandler(fetcher)({ request: request(body, await human()), env: env(db) });
    assert.equal(r.status, 400, JSON.stringify(body));
  }
  assert.equal(calls.n, 0);
  db.raw.close();
});

test('each demo builds one Noul per thing code needs to decide', () => {
  const m = 'jev-1.14.0';
  const par = buildRequest({ demo: 'parallel', claim: 'The bridge opened in 1937.', sources: [{ url: 'https://www.Example.com/a', text: 'The bridge opened to traffic in May 1937.' }, { url: 'https://b.org/x', text: 'Construction finished in 1936, with opening the next spring.' }] }, m);
  assert.deepEqual(Object.keys(par.questions), ['s1_supports', 's1_contradicts', 's2_supports', 's2_contradicts']);
  assert.equal(par.state.sources[0].site, 'example.com');
  const treg = buildRequest({ demo: 'treg', query: { name: 'Dana Reyes', email: 'dana@x.io' }, candidates: [{ source: 'A', name: 'D. Reyes' }, { source: 'B', name: 'Dana Reyes', phone: '415' }] }, m);
  assert.deepEqual(Object.keys(treg.questions), ['same_1', 'same_2']);
  assert.equal(Object.keys(buildRequest({ demo: 'treg_src', need: 'her work email' }, m).questions).length, Object.keys(TREG_SOURCES).length);
  assert.equal(Object.keys(buildRequest({ demo: 'tools', message: 'move my 3pm to Thursday' }, m).questions).length, Object.keys(TOOLSETS).length);
  const br = buildRequest({ demo: 'browser', step: 'open the cart', page: 'shop', elements: [{ id: 'cart', role: 'link', text: 'Cart (2)' }] }, m);
  assert.deepEqual(Object.keys(br.questions), ['target_on_page', 'el_cart']);
  assert.deepEqual(Object.keys(buildRequest({ demo: 'calib', question: 'refund', text: 'I want my money back' }, m).questions), ['refund']);
  const fo = buildRequest({ demo: 'focus', goal: 'write the Jev Focus README', app: 'Google Chrome', title: 'Home / X', url: 'https://x.com/home' }, m);
  assert.deepEqual(Object.keys(fo.questions), ['on_task', 'social_feed', 'video', 'game', 'news', 'shopping']);
  assert.deepEqual(fo.state, { goal: 'write the Jev Focus README', screen: { app: 'Google Chrome', window_title: 'Home / X', url: 'https://x.com/home' } });
  assert.equal(buildRequest({ demo: 'focus', goal: 'x', app: 'Code' }, m), null);
});

test('focus questions match the menu-bar app\'s questions.json', async () => {
  const { readFile } = await import('node:fs/promises');
  const app = JSON.parse(await readFile(new URL('../../../public/jev/demos/craz/app/questions.json', import.meta.url), 'utf8'));
  assert.deepEqual(app.on_task, FOCUS_ON_TASK);
  assert.deepEqual(app.distractions, FOCUS_DISTRACTIONS);
});

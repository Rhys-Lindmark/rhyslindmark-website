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

// ---- Pattern demos: Choices ride with Nouls in one call ---------------------
function choiceJev() {
  const calls = { bodies: [] };
  const fetcher = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.bodies.push(body);
    const answers = Object.fromEntries(Object.entries(body.questions).map(([k, q]) => {
      if (q.type !== 'choice') return [k, { type: 'noul', noul: .9 }];
      const keys = Object.keys(q.criteria);
      return [k, { type: 'choice', choice: keys[1], probabilities: Object.fromEntries(keys.map((o, i) => [o, i === 1 ? .8 : .2 / (keys.length - 1)])), confidence: .8 }];
    }));
    return Response.json({ model: 'jev-1.14.0', answers });
  };
  return { fetcher, calls };
}
const FOLLOWUP = { demo: 'followup', invoice_id: 'INV-2041', terms: 'Net 30', email: 'The second onsite visit was a call.', lines: [{ item: 'Workshop', amount: '$6,400' }, { item: 'Onsite, Oct 14', amount: '$1,600' }, { item: 'Onsite, Oct 28', amount: '$1,600' }] };

test('followup asks both gates and both follow-up Choices in one call, and returns Choices whole', async () => {
  const db = database(); const { fetcher, calls } = choiceJev();
  const r = await createHandler(fetcher)({ request: request(FOLLOWUP, await human()), env: env(db) });
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(calls.bodies.length, 1);
  assert.deepEqual(Object.keys(data.request.questions), ['dispute', 'which_line', 'wants_document', 'which_document']);
  assert.deepEqual(Object.keys(data.request.questions.which_line.criteria), ['L1', 'L2', 'L3']);
  assert.equal(data.answers.dispute, .9);
  assert.equal(data.answers.which_line.choice, 'L2');
  assert.equal(data.response.answers.which_line.type, 'choice');
  assert.equal(data.response.answers.dispute.type, 'noul');
  db.raw.close();
});

test('a Choice whose pick is not an option is an error, never a guess', async () => {
  const db = database();
  const fetcher = async (url, init) => {
    const body = JSON.parse(init.body);
    return Response.json({ answers: Object.fromEntries(Object.entries(body.questions).map(([k, q]) => [k, q.type === 'choice' ? { choice: 'L9', probabilities: { L1: 1 } } : { noul: .5 }])) });
  };
  const r = await createHandler(fetcher)({ request: request(FOLLOWUP, await human()), env: env(db) });
  assert.equal(r.status, 502);
  db.raw.close();
});

test('intents: one Choice over the menu plus done, and a check on the last pick only when there is one', () => {
  const first = buildRequest({ demo: 'intents', order: 'a cold brew and a matcha', cart: [] }, 'm');
  assert.deepEqual(Object.keys(first.questions), ['next']);
  assert.ok('done' in first.questions.next.criteria);
  const second = buildRequest({ demo: 'intents', order: 'a cold brew and a matcha', cart: ['cold_brew'], last_added: 'cold_brew' }, 'm');
  assert.deepEqual(Object.keys(second.questions), ['next', 'check_last']);
  assert.equal(second.state.last_added, 'Cold brew coffee');
  assert.deepEqual(second.state.cart, ['Cold brew coffee']);
  assert.equal(buildRequest({ demo: 'intents', order: 'x latte', cart: ['matcha'] }, 'm'), null);
  assert.equal(buildRequest({ demo: 'intents', order: 'x latte', cart: [], last_added: 'latte' }, 'm'), null);
});

test('keylines: whole document once with a Noul per line, or one line alone', () => {
  const lines = ['Refunds & Cancellations', 'Monthly plans can be cancelled anytime.', 'Annual plans are prorated if cancelled within 60 days.'];
  const whole = buildRequest({ demo: 'keylines', ask: 'answers', question: 'Can I get money back?', lines }, 'm');
  assert.deepEqual(Object.keys(whole.state.doc), ['L1', 'L2', 'L3']);
  assert.deepEqual(Object.keys(whole.questions), ['q_L1', 'q_L2', 'q_L3']);
  const alone = buildRequest({ demo: 'keylines', ask: 'answers', question: 'Can I get money back?', lines, only: 3 }, 'm');
  assert.deepEqual(alone.state.doc, { L3: lines[2] });
  assert.deepEqual(Object.keys(alone.questions), ['q_L3']);
  assert.equal(buildRequest({ demo: 'keylines', ask: 'root_cause', lines, question: 'x?' }, 'm'), null);
  assert.equal(buildRequest({ demo: 'keylines', ask: 'answers', question: 'Can I?', lines, only: 4 }, 'm'), null);
});

test('batching: one question, every question, or 1 to 100 topics, always with the same email state', () => {
  const email = { from: 'Dana <ap@example.com>', subject: 'W-9', body: 'Our AP team needs your W-9 before we can pay.' };
  const one = buildRequest({ demo: 'batching', email, ask: ['is_spam'] }, 'm');
  assert.deepEqual(Object.keys(one.questions), ['is_spam']);
  const all = buildRequest({ demo: 'batching', email, ask: 'all' }, 'm');
  assert.equal(Object.keys(all.questions).length, 15);
  assert.equal(all.questions.which_document.type, 'choice');
  assert.deepEqual(all.state, one.state);
  assert.equal(all.state.email.body, email.body);
  const tags = buildRequest({ demo: 'batching', email, tags: 100 }, 'm');
  assert.equal(Object.keys(tags.questions).length, 100);
  assert.deepEqual(tags.state, one.state);
  for (const bad of [{ ask: ['nope'] }, { ask: [] }, { ask: ['is_spam', 'is_spam'] }, { tags: 0 }, { tags: 101 }, { tags: 5, ask: 'all' }, {}])
    assert.equal(buildRequest({ demo: 'batching', email, ...bad }, 'm'), null, JSON.stringify(bad));
  assert.equal(buildRequest({ demo: 'batching', email: { body: 'x'.repeat(1201) }, ask: 'all' }, 'm'), null);
});

test('batching reserves less than the default per call', async () => {
  const db = database(); const { fetcher } = choiceJev();
  const r = await createHandler(fetcher)({ request: request({ demo: 'batching', email: { body: 'Dashboards are down.' }, ask: ['is_outage'] }, await human()), env: env(db) });
  assert.equal(r.status, 200);
  assert.equal(reserved(db), 400);
  db.raw.close();
});

test('followup can ask a subset: the gates first, then a follow-up (the anti-pattern path)', () => {
  const gates = buildRequest({ ...FOLLOWUP, ask: ['wants_document', 'dispute'] }, 'm');
  assert.deepEqual(Object.keys(gates.questions), ['dispute', 'wants_document']);
  assert.deepEqual(Object.keys(buildRequest({ ...FOLLOWUP, ask: ['which_line'] }, 'm').questions), ['which_line']);
  assert.equal(buildRequest({ ...FOLLOWUP, ask: [] }, 'm'), null);
  assert.equal(buildRequest({ ...FOLLOWUP, ask: ['nope'] }, 'm'), null);
});

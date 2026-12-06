import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from './jev.js';
import { jevRequest, attachDecisions, verdict, cleanResults, exaInput } from '../_lib/exa-decisions.js';

const db = { prepare() { return { bind() { return { async first() { return { uses: 1, reserved_micros: 10000 }; }, async run() { return {}; } }; } }; } };
const env = { JEV_ENABLED: '1', JEV_API_KEY: 'test-key-placeholder', JEV_TURNSTILE_SECRET: 't', JEV_KEY_SECRET: 's', JEV_DB: db, SIGNAL_GARDEN_EXA_API_KEY: 'exa-test-key' };
const make = body => new Request('https://ai.rhyslindmark.com/api/jev', { method: 'POST', headers: { Origin: 'https://ai.rhyslindmark.com', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1' }, body: JSON.stringify({ verification_token: 'tok', ...body }) });
const questions = {
  raised_12m: { type: 'noul', instructions: 'Has the company announced a funding round in the last 12 months?' },
  deployment: { type: 'choice', instructions: 'Where does the company run its models?', criteria: { cloud: 'Its own cloud', customer: "The customer's cloud", both: 'Both' } },
};
const exaData = { results: [
  { url: 'https://a.com/x', title: 'A', publishedDate: '2026-10-01T00:00:00Z', highlights: ['Fireworks raised $250M', 'Series C'] },
  { url: 'javascript:alert(1)', title: 'bad', highlights: ['x'] },
  { url: 'https://b.com', title: 'B', highlights: [] },
  { url: 'https://c.com', title: 'C', highlights: ['  ', 'Runs on AWS and on-prem'] },
] };
const jevAnswers = { raised_12m: { type: 'noul', noul: 0.96 }, deployment: { type: 'choice', choice: 'both', probabilities: { cloud: 0.08, customer: 0.02, both: 0.9 }, confidence: 0.85 } };
const handler = (jev, exa = () => Response.json(exaData), seen = {}) => {
  const h = createHandler(async (url, init) => {
    if (url.includes('siteverify')) return Response.json({ success: true, hostname: 'ai.rhyslindmark.com', action: 'jev_check' });
    if (url.includes('api.exa.ai')) { seen.exa = { headers: init.headers, body: JSON.parse(init.body) }; return exa(); }
    seen.jev = JSON.parse(init.body); return jev();
  });
  return body => h({ request: make(body), env });
};

test('exa: searches, sends the top results with text to Jev in one call, and attaches verdicts', async () => {
  const seen = {};
  const r = await handler(() => Response.json({ model: 'jev-1.14.0', answers: jevAnswers }), undefined, seen)({ demo: 'exa', query: ' Fireworks AI funding ', questions });
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(seen.exa.headers['x-api-key'], 'exa-test-key');
  assert.deepEqual(seen.exa.body, { query: 'Fireworks AI funding', type: 'auto', numResults: 8, contents: { highlights: true } });
  assert.deepEqual(seen.jev.state.results.map(x => [x.n, x.url, x.text]), [[1, 'https://a.com/x', 'Fireworks raised $250M ... Series C'], [2, 'https://c.com', 'Runs on AWS and on-prem']]);
  assert.deepEqual(Object.keys(seen.jev.questions), ['raised_12m', 'deployment']);
  assert.equal(b.results.length, 3);
  assert.equal(b.results[0].publishedDate, '2026-10-01');
  assert.deepEqual(b.decisions.sources, ['https://a.com/x', 'https://c.com']);
  assert.equal(b.decisions.answers.raised_12m.verdict, 'yes');
  assert.equal(b.decisions.answers.deployment.verdict, 'both');
  assert.ok(!JSON.stringify(b).includes('test-key') && !JSON.stringify(b).includes('exa-test-key'));
});

test('exa: a failed Jev call is an error on the decisions, never a "no", and the results still come back', async () => {
  for (const jev of [() => new Response('upstream secret', { status: 429 }), () => { throw Error('down'); }]) {
    const r = await handler(jev)({ demo: 'exa', query: 'Fireworks AI funding', questions });
    assert.equal(r.status, 200);
    const b = await r.json();
    assert.equal(b.results.length, 3);
    assert.match(b.decisions.error, /^jev_/);
    assert.ok(!JSON.stringify(b).includes('upstream secret'));
  }
  const bad = await (await handler(() => Response.json({ answers: { raised_12m: { noul: 1.4 }, deployment: jevAnswers.deployment } }))({ demo: 'exa', query: 'Fireworks AI funding', questions })).json();
  assert.deepEqual(bad.decisions, { error: 'bad_answer' });
});

test('exa: no readable results means no Jev call; an Exa failure is a 502 or 429', async () => {
  let jevCalls = 0;
  const empty = await (await handler(() => { jevCalls++; }, () => Response.json({ results: [{ url: 'https://b.com', title: 'B', highlights: [] }] }))({ demo: 'exa', query: 'Fireworks AI funding', questions })).json();
  assert.deepEqual(empty.decisions, { error: 'no_text' });
  assert.equal(jevCalls, 0);
  assert.equal((await handler(() => {}, () => new Response('', { status: 500 }))({ demo: 'exa', query: 'Fireworks AI funding', questions })).status, 502);
  assert.equal((await handler(() => {}, () => new Response('', { status: 429 }))({ demo: 'exa', query: 'Fireworks AI funding', questions })).status, 429);
});

test('exa: rejects bad queries and questions before any call', async () => {
  let calls = 0;
  const h = handler(() => { calls++; }, () => { calls++; });
  for (const body of [{ query: 'hi', questions }, { query: 'x'.repeat(301), questions }, { query: 'ok query', questions: {} },
    { query: 'ok query', questions: { Bad: questions.raised_12m } }, { query: 'ok query', questions: { s: { type: 'score', instructions: 'x', criteria: ['a', 'b'] } } },
    { query: 'ok query', questions: { c: { type: 'choice', instructions: 'x', criteria: { only: 'one' } } } },
    { query: 'ok query', questions: Object.fromEntries(Array.from({ length: 7 }, (_, i) => ['q' + i, questions.raised_12m])) }])
    assert.equal((await h({ demo: 'exa', ...body })).status, 400);
  assert.equal(calls, 0);
});

test('exa helpers match practice problem 6', () => {
  const results = cleanResults(exaData);
  assert.equal(jevRequest('m', 'q', results, questions, 1).state.results.length, 1);
  assert.equal(jevRequest('m', 'q', results, questions, 5, 5).state.results[0].text, 'Firew');
  assert.equal(jevRequest('m', 'q', [], questions), null);
  assert.equal(verdict(questions.raised_12m, { noul: 0.3 }), 'no');
  assert.equal(verdict(questions.raised_12m, { noul: 0.5 }), 'unsure');
  assert.equal(verdict(questions.raised_12m, { noul: true }), null);
  assert.equal(verdict(questions.deployment, { probabilities: { cloud: 0.6, customer: 0.1, both: 0.3 } }), 'unsure');
  assert.equal(verdict(questions.deployment, { probabilities: {} }), null);
  assert.deepEqual(attachDecisions(null, null), { error: 'no_text' });
  assert.deepEqual(attachDecisions({ questions, state: { results: [] } }, { error: 402 }), { error: 'jev_402' });
  assert.equal(exaInput({ query: 'abc', questions }).query, 'abc');
});

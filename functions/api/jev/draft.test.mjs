import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHandler } from './draft.js';
import { issueHumanCookie } from '../../_lib/jev-access.js';
import { normalizeSet, pick, commitment, readRead, buildRead, buildJudge } from '../../_lib/jev-draft.js';

function database() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(readFileSync(new URL('../../../jev-schema.sql', import.meta.url), 'utf8'));
  return { raw, prepare(sql) { return { async first() { return raw.prepare(sql).get() || null; }, bind(...v) { return { async first() { return raw.prepare(sql).get(...v) || null; }, async run() { return raw.prepare(sql).run(...v); } }; } }; } };
}
const env = db => ({ JEV_ENABLED: '1', JEV_API_KEY: 'server-only-test-key', JEV_KEY_SECRET: 'salt', JEV_DB: db });
const IMAGE = '/9j/' + 'A'.repeat(2000);
const request = (body, cookie) => new Request('https://ai.rhyslindmark.com/api/jev/draft', { method: 'POST', headers: { Origin: 'https://ai.rhyslindmark.com', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
const human = async () => (await issueHumanCookie('salt')).header.split(';')[0];
const reserved = db => db.raw.prepare('SELECT reserved_micros FROM jev_budget').get().reserved_micros;

const RATINGS = [
  { name: 'Bolt Phaser', color: 'R', rarity: 'common', types: ['Instant'], ever_drawn_win_rate: 0.60, win_rate: 0.58, avg_seen: 3, url: 'https://x/1.webp' },
  { name: 'Tribble Swarm', color: 'G', rarity: 'common', types: ['Creature - Tribble'], ever_drawn_win_rate: 0.56, win_rate: 0.55, avg_seen: 6, url: 'https://x/2.webp' },
  { name: 'Away Team', color: 'W', rarity: 'uncommon', types: ['Creature - Human'], ever_drawn_win_rate: 0.58, win_rate: 0.56, avg_seen: 4, url: 'https://x/3.webp' },
  { name: 'Warp Core', color: '', rarity: 'common', types: ['Artifact'], ever_drawn_win_rate: null, win_rate: null, avg_seen: 8, url: 'https://x/4.webp' },
];

// in: which cards Jev sees in the pack / picked pile
function fakeWorld({ pack = ['Bolt Phaser', 'Tribble Swarm', 'Away Team'], pool = [], isDraft = 0.65, fail = null } = {}) {
  const calls = { jev: [], ratings: 0 };
  const fetcher = async (url, init = {}) => {
    if (String(url).startsWith('https://www.17lands.com/')) { calls.ratings++; return Response.json(RATINGS); }
    if (String(url).startsWith('https://api.scryfall.com/')) {
      const names = JSON.parse(init.body).identifiers.map(i => i.name);
      return Response.json({ data: names.map(name => ({ name, mana_cost: '{1}', cmc: 1, oracle_text: name === 'Bolt Phaser' ? 'Deal 3 damage to target creature.' : 'Vanilla.' })) });
    }
    assert.equal(init.headers.Authorization, 'Bearer server-only-test-key');
    const body = JSON.parse(init.body);
    calls.jev.push({ body, headers: init.headers });
    if (fail && calls.jev.length === fail.at) return new Response('nope', { status: fail.status });
    const answers = {};
    for (const [id, q] of Object.entries(body.questions)) {
      if (q.type === 'box') { const i = +id.slice(4); answers[id] = { box: { top: 0.1, bottom: 0.4, left: 0.1 + 0.15 * i, right: 0.2 + 0.15 * i } }; } // one spot per card
      else if (q.type === 'choice') answers[id] = { probabilities: Object.fromEntries(Object.keys(q.criteria).map((k, i) => [k, i === 0 ? 0.9 : 0.1 / (Object.keys(q.criteria).length - 1)])) };
      else if (id === 'is_draft') answers[id] = { noul: isDraft };
      else if (id === 'has_pool') answers[id] = { noul: pool.length ? 0.9 : 0.1 };
      else if (id === 'any_selected') answers[id] = { noul: 0.2 };
      else if (id.startsWith('pack_')) answers[id] = { noul: pack.includes(RATINGS[+id.slice(5)]?.name) ? 0.95 : 0.02 };
      else if (id.startsWith('pool_removal_')) answers[id] = { noul: 0.1 };
      else if (id.startsWith('pool_')) answers[id] = { noul: pool.includes(RATINGS[+id.slice(5)]?.name) ? 0.9 : 0.5 };
      else if (id.startsWith('removal_')) answers[id] = { noul: RATINGS[+id.slice(8)]?.name === 'Bolt Phaser' ? 0.95 : 0.05 };
      else if (id.startsWith('synergy_')) answers[id] = { noul: 0.5 };
    }
    return Response.json({ model: 'jev-1.14.0', answers, usage: { input_tokens: 1000 } });
  };
  return { fetcher, calls };
}

test('no login: no Jev call and no reservation', async () => {
  const db = database(); const { fetcher, calls } = fakeWorld();
  const r = await createHandler(fetcher, () => null)({ request: request({ image: IMAGE }), env: env(db) });
  assert.equal(r.status, 403); assert.equal((await r.json()).needs_human, true);
  assert.equal(calls.jev.length, 0); assert.equal(reserved(db), 0);
  db.raw.close();
});

test('a screenshot that is not a JPEG is refused before any call', async () => {
  const db = database(); const { fetcher, calls } = fakeWorld();
  const r = await createHandler(fetcher, () => null)({ request: request({ image: 'iVBORw0KGgo' + 'A'.repeat(2000) }, await human()), env: env(db) });
  assert.equal(r.status, 400); assert.equal(calls.jev.length, 0);
  db.raw.close();
});

test('a pick: read, then judge and boxes; the key never leaves the server; the image is not echoed', async () => {
  const db = database(); const { fetcher, calls } = fakeWorld();
  const r = await createHandler(fetcher, () => null)({ request: request({ image: IMAGE }, await human()), env: env(db) });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(calls.jev.length, 3);
  assert.equal(calls.jev[0].headers['TypeSafe-Danger-Zone-Images'], 'true');
  assert.equal(calls.jev[1].headers['TypeSafe-Danger-Zone-Images'], undefined, 'judge is text only');
  assert.equal(Object.keys(calls.jev[0].body.questions).length, 2 + 2 * (RATINGS.length + 5), 'every card, plus the five basics');
  assert.deepEqual(d.pack.map(c => c.name).sort(), ['Away Team', 'Bolt Phaser', 'Tribble Swarm']);
  assert.deepEqual(d.pool, [], 'has_pool is a no, so the 0.5 pool reads are ignored');
  assert.equal(d.pick.choice, 'Bolt Phaser');
  assert.equal(d.pick.rows.length, 3);
  const text = JSON.stringify(d);
  assert.equal(text.includes('server-only-test-key'), false);
  assert.equal(text.includes(IMAGE.slice(0, 200)), false);
  assert.equal(reserved(db), 5000);
  db.raw.close();
});

test('not a draft: no pack cards, no second call', async () => {
  const db = database(); const { fetcher, calls } = fakeWorld({ pack: [], isDraft: 0.02 });
  const r = await createHandler(fetcher, () => null)({ request: request({ image: IMAGE }, await human()), env: env(db) });
  const d = await r.json();
  assert.equal(r.status, 200); assert.equal(calls.jev.length, 1); assert.equal(d.pick, null);
  db.raw.close();
});

test('gameplay: cards on the battlefield, but is_draft is a no, so no pick', async () => {
  const db = database(); const { fetcher, calls } = fakeWorld({ isDraft: 0.02 });
  const r = await createHandler(fetcher, () => null)({ request: request({ image: IMAGE }, await human()), env: env(db) });
  const d = await r.json();
  assert.equal(r.status, 200); assert.equal(d.draft, false); assert.equal(d.pick, null); assert.equal(calls.jev.length, 1);
  db.raw.close();
});

test('a failed Jev call is an error, never a pick', async () => {
  const db = database(); const { fetcher } = fakeWorld({ fail: { at: 2, status: 500 } });
  const r = await createHandler(fetcher, () => null)({ request: request({ image: IMAGE }, await human()), env: env(db) });
  assert.equal(r.status, 502); assert.equal((await r.json()).pick, undefined);
  db.raw.close();
});

test('the pick table: off color and removal only count once colors settle', () => {
  const set = normalizeSet('T', RATINGS, { 'Bolt Phaser': { oracle_text: 'Deal 3.' } });
  const card = n => ({ card: set.cards.find(c => c.name === n), p: 0.95 });
  // Pick 1: raw power wins.
  assert.equal(pick(set, [card('Bolt Phaser'), card('Away Team')], []).pick.card.name, 'Bolt Phaser');
  // One color picked: the second color is still open, so nothing is off color.
  const mono = Array.from({ length: 12 }, () => card('Away Team'));
  assert.equal(pick(set, [card('Bolt Phaser'), card('Away Team')], mono).pick.card.name, 'Bolt Phaser');
  // 12 white and green cards picked: a red card pays the off-color cost.
  const pile = Array.from({ length: 12 }, (_, i) => card(i % 2 ? 'Away Team' : 'Tribble Swarm'));
  const r = pick(set, [card('Bolt Phaser'), card('Away Team')], pile);
  assert.equal(commitment(12), 0.9);
  assert.equal(r.pick.card.name, 'Away Team');
  assert.ok(r.rows.find(x => x.card.name === 'Bolt Phaser').terms.some(t => t.name === 'off color'));
  assert.equal(r.data_top.card.name, 'Bolt Phaser', '17lands alone would still take the red card');
});

test('a card with no 17lands data scores as the average rated card of its rarity', () => {
  const ratings = [
    ...Array.from({ length: 5 }, (_, i) => ({ name: `Common ${i}`, color: 'G', rarity: 'common', types: [], ever_drawn_win_rate: 0.55, win_rate: null, avg_seen: 5 })),
    ...Array.from({ length: 5 }, (_, i) => ({ name: `Rare ${i}`, color: 'G', rarity: 'rare', types: [], ever_drawn_win_rate: 0.60, win_rate: null, avg_seen: 3 })),
    { name: 'New Mythic', color: 'G', rarity: 'mythic', types: [] },
  ];
  const set = normalizeSet('T', ratings);
  const card = n => ({ card: set.cards.find(c => c.name === n), p: 0.95 });
  // Set average 57.5%: rares +2.5. No mythic is rated, so the mythic borrows the rares'.
  const r = pick(set, [card('Common 0'), card('New Mythic')], []);
  assert.equal(r.pick.card.name, 'New Mythic');
  assert.equal(r.pick.power.source, 'rarity');
  assert.ok(Math.abs(r.pick.score - 2.5) < 1e-9);
  assert.equal(r.pick.power.pp17, 0, '17lands alone scores no data as 0');
});

test('synergy counts from pick 2, before colors settle', () => {
  const set = normalizeSet('T', RATINGS);
  const card = n => ({ card: set.cards.find(c => c.name === n), p: 0.95 });
  // Tribble Swarm -2 (GIH WR 56% vs 58%); Warp Core -2.75 (ALSA 8 vs 5.25), +1.5 synergy = -1.25.
  const warp = set.cards.find(c => c.name === 'Warp Core').i;
  const r = pick(set, [card('Tribble Swarm'), card('Warp Core')], [card('Away Team')], { synergy: { [warp]: 0.9 } });
  assert.equal(r.commitment, 0);
  assert.equal(r.pick.card.name, 'Warp Core');
  assert.equal(r.data_top.card.name, 'Tribble Swarm');
});

test('two cards read for one card image: the stronger read stays', () => {
  const set = normalizeSet('T', RATINGS);
  const [bolt, away, tribble] = ['Bolt Phaser', 'Away Team', 'Tribble Swarm'].map(n => set.cards.find(c => c.name === n));
  const pack = [{ card: bolt, p: 0.74 }, { card: away, p: 0.99 }, { card: tribble, p: 0.95 }];
  const boxes = { [bolt.i]: { top: 0.15, bottom: 0.41, left: 0.13, right: 0.24 }, [away.i]: { top: 0.16, bottom: 0.41, left: 0.15, right: 0.25 }, [tribble.i]: { top: 0.17, bottom: 0.41, left: 0.22, right: 0.34 } };
  const r = pick(set, pack, [], {}, boxes);
  assert.deepEqual(r.rows.map(x => x.card.name).sort(), ['Away Team', 'Tribble Swarm'], 'a neighbor that overlaps a little stays');
  assert.deepEqual(r.dropped, [{ name: 'Bolt Phaser', p: 0.74, same_image_as: 'Away Team' }]);
});

test('basic lands: read candidates, never judged or picked; a look-alike on the same image drops', () => {
  const set = normalizeSet('T', RATINGS);
  const forest = set.cards.find(c => c.name === 'Forest'), warp = set.cards.find(c => c.name === 'Warp Core'), away = set.cards.find(c => c.name === 'Away Team');
  assert.ok(forest.basic && set.cards.length === RATINGS.length + 5);
  const read = buildRead(set, 'ref', { type: 'image', format: 'jpg', data_base64: 'x' });
  assert.ok(read.questions[`pack_${forest.i}`]);
  const pack = [{ card: forest, p: 0.97 }, { card: warp, p: 0.8 }, { card: away, p: 0.99 }];
  assert.ok(!Object.keys(buildJudge(pack, []).questions).some(k => k.endsWith(`_${forest.i}`)), 'no judge question for a basic');
  const boxes = { [forest.i]: { top: 0.1, bottom: 0.4, left: 0.5, right: 0.6 }, [warp.i]: { top: 0.1, bottom: 0.4, left: 0.51, right: 0.6 }, [away.i]: { top: 0.1, bottom: 0.4, left: 0.1, right: 0.2 } };
  const r = pick(set, pack, [], {}, boxes);
  assert.deepEqual(r.rows.map(x => x.card.name), ['Away Team']);
  assert.deepEqual(r.basics, ['Forest']);
  assert.equal(r.dropped[0].name, 'Warp Core');
});

test('a missing answer is an error, not a no', () => {
  const set = normalizeSet('T', RATINGS);
  const body = buildRead(set, 'ref', { type: 'image', format: 'jpg', data_base64: 'x' });
  const answers = Object.fromEntries(Object.keys(body.questions).map(k => [k, { noul: 0.1 }]));
  delete answers.pack_2;
  assert.throws(() => readRead({ answers }, set), /pack_2/);
});

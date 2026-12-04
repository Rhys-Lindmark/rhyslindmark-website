// POST /jev/races/move: one live move for the hosted race page (ai.rhyslindmark.com/jev/races).
// Source of truth: jev/takehome/races/pages-move.js; publish.sh copies it to the website's
// functions/jev/races/move.js. The /jev login in _middleware.js runs before this, so only
// logged-in viewers can spend the site's keys.
//
// Body: { game, lane, s } (the game's state). The function rebuilds the turn with the same
// pure game module the page runs, so the page can't send its own prompt, and returns the raw
// response the page reads with lanes.mjs (the same shape as a recording).
// Or { game: 'twenty-pool', oracle: { category, thing } }: Jev's answers about a typed thing.
// Or { game: 'twenty', oracle: { thing, path } }: one step of Jev placing a noun WordNet lacks.
// Or { game: 'magic', lookup: name }: a typed card's data from Scryfall.
// Or { game: 'twenty', lookup: 'bat#2' }: a typed noun's place, from WordNet's index.
import { loadKey } from '../../_lib/jev-key.js';
import { databaseFor } from '../../_lib/jev-database.js';
import { LANES, moveRequest, withImage, keep, JEV_URL, JEV_MODEL } from '../../../public/jev/races/lanes.mjs';
import { loadPlus, plusRequest } from '../../../public/jev/races/games/geo-plus.mjs';
import geo from '../../../public/jev/races/games/geo.mjs';
import twenty from '../../../public/jev/races/games/twenty.mjs';
import twentyPool from '../../../public/jev/races/games/twenty-pool.mjs';
import adventure from '../../../public/jev/races/games/adventure.mjs';
import magic, { scryfallGetter } from '../../../public/jev/races/games/magic.mjs';

const GAMES = { geo, twenty, adventure, magic, 'twenty-pool': twentyPool };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } });
const asset = (env, request, path) => env.ASSETS.fetch(new URL('/jev/races/data/' + path, request.url));

function base64(buf) {
  const bytes = new Uint8Array(buf); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function onRequestPost({ request, env }) {
  let input;
  try { input = await request.json(); } catch { return json({ error: 'bad JSON' }, 400); }
  const { game, oracle } = input || {};
  if (!Object.hasOwn(GAMES, game)) return json({ error: 'bad move' }, 400);
  const load = () => GAMES[game].load(p => asset(env, request, p).then(r => r.json()));

  // Body { game: 'twenty-pool', oracle: { category, thing } }: the archived 20 Questions' "Type
  // anything" (Jev answers its questions about the thing, one Noul each), or { game: 'twenty',
  // oracle: { thing, path } }: one step of Jev placing a noun in 20 Questions' tree.
  if (oracle) {
    let o;
    try { o = GAMES[game].oracleFor?.(await load(), oracle.category, oracle.thing, oracle.path); } catch {}
    if (!o) return json({ error: 'Type a thing: letters and spaces, up to 40 characters' }, 400);
    return call(env, request, 'jev', o.turn);
  }

  // Body { game: 'magic', lookup: name }: Magic 20 Questions' typed card, from Scryfall's fuzzy
  // name search (the same lookupCard the local server runs).
  if (input.lookup != null) {
    try {
      const l = GAMES[game].lookupFor?.(await load(), 'type:' + input.lookup);
      if (!l) return json({ error: 'Nothing to look up' }, 400);
      const t0 = Date.now();
      // 20 Questions reads WordNet's index (a site asset); Magic asks Scryfall.
      const found = GAMES[game].lookup ? await GAMES[game].lookup({ readJson: p => asset(env, request, p).then(r => r.json()) }, l, await load())
        : { card: await GAMES[game].lookupCard(scryfallGetter(fetch), l.name) };
      return json({ ...found, ms: Date.now() - t0 });
    } catch (e) { return json({ error: String(e.message).slice(0, 120) }, 400); }
  }

  // Body { game: 'geo', lane: 'jevpp', part }: one of Jev++'s requests (games/geo-plus.mjs),
  // built here from `part`, which plusRequest checks (known photo, view, kind, countries).
  if (game === 'geo' && input.lane === 'jevpp') {
    let req;
    try { req = plusRequest(await loadPlus(p => asset(env, request, p).then(r => r.json())), input.part ?? {}, JEV_MODEL); } catch { return json({ error: 'bad Jev++ request' }, 400); }
    const key = await loadKey({ ...env, JEV_DB: databaseFor(env) }).catch(() => null);
    if (!key) return json({ error: "Jev isn't set up on this site" }, 503);
    req.body.assets = { photo: { type: 'image', format: 'jpg', data_base64: base64(await asset(env, request, req.image).then(r => r.arrayBuffer())) } };
    const t0 = Date.now();
    const r = await fetch(JEV_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'TypeSafe-Danger-Zone-Images': 'true' }, body: JSON.stringify(req.body) });
    const ms = Date.now() - t0;
    if (!r.ok) return json({ error: `Jev++ HTTP ${r.status}` }, 502);
    return json(keep('jev', await r.json(), ms));
  }

  const { lane, s } = input;
  if (!Object.hasOwn(LANES, lane) || LANES[lane].kind === 'plus' || !s || typeof s !== 'object') return json({ error: 'bad move' }, 400);
  let turn;
  try {
    const data = await load();
    if (GAMES[game].done(s)) return json({ error: 'game over' }, 400);
    turn = GAMES[game].turn(data, s);
  } catch { return json({ error: 'bad state' }, 400); }
  return call(env, request, lane, turn);
}

async function call(env, request, lane, turn) {
  let key, why = '';
  try { key = LANES[lane].kind === 'jev' ? await loadKey({ ...env, JEV_DB: databaseFor(env) }) : env.OPENROUTER_API_KEY; } catch (e) { why = ` (${e.name}: ${String(e.message).slice(0, 80)})`; }
  if (!key) return json({ error: `${LANES[lane].label} isn't set up on this site${why}` }, 503);
  const req = moveRequest(lane, turn);
  const b64 = turn.image ? base64(await asset(env, request, turn.image.path).then(r => r.arrayBuffer())) : undefined;
  const extra = withImage(lane, turn, req.body, b64);

  const t0 = Date.now();
  const r = await fetch(req.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'X-Title': 'jev-races', ...extra }, body: JSON.stringify(req.body) });
  const ms = Date.now() - t0;
  // A failed call is an error, never a move.
  if (!r.ok) return json({ error: `${LANES[lane].label} HTTP ${r.status}` }, 502);
  return json(keep(lane, await r.json(), ms));
}

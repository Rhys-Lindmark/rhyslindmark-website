// Jev Draft demo page. The server (/api/jev/draft) asks Jev and runs the pick
// table; this page sends the screenshot and draws what came back.
import { YES, NO, band, $, el, pct, errorLine, createFlow, loadSketch } from '../kit/kit.js?v=kit-2';

const SAMPLES = [
  { id: 'p1p1', label: 'Pack 1, pick 1' },
  { id: 'p1p6', label: 'Pack 1, pick 6' },
  { id: 'p2p10', label: 'Pack 2, pick 10' },
];
const COLOR = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
const err = errorLine($('error'));
const flow = createFlow($('fl-svg'), $('fl-log'), { page: 'Draft screen', pageSub: 'screenshot', jevSub: '670 questions, then 2 calls', decide: '17lands + table', action: 'The pick', actionSub: 'outlined' });
let image = null; // base64 JPEG, at most 1568 px wide

// ---------- the screenshot: a sample, a file or a paste, resized to 1568 px
async function useBlob(blob, name) {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, 1568 / bmp.width);
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.85);
  image = url.split(',')[1];
  $('shot').src = url;
  $('shot').alt = `Draft screen: ${name}`;
  $('boxes').innerHTML = '';
  $('stats').textContent = '';
}
async function useSample(s) {
  document.querySelectorAll('#samples .chip').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === s.id)));
  const r = await fetch(`/jev/demos/draft/samples/${s.id}.jpg`);
  await useBlob(await r.blob(), s.label);
}
for (const s of SAMPLES) {
  const b = el('button', 'chip', s.label);
  b.type = 'button'; b.dataset.id = s.id;
  b.onclick = () => useSample(s);
  $('samples').append(b);
}
$('file').onchange = e => { const f = e.target.files[0]; if (f) useBlob(f, f.name); };
addEventListener('paste', e => {
  const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith('image/'));
  if (f) { e.preventDefault(); document.querySelectorAll('#samples .chip').forEach(b => b.setAttribute('aria-pressed', 'false')); useBlob(f, 'pasted screenshot'); }
});
useSample(SAMPLES[1]);

// ---------- the call
$('run').onclick = async () => {
  if (!image) return err('Pick a sample or add a screenshot first.');
  err('');
  $('run').disabled = true; $('run').textContent = 'Reading…';
  flow.sent('draft screen', '~670');
  const t0 = performance.now();
  try {
    let r, data;
    try {
      r = await fetch('/api/jev/draft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image, set: 'TRK' }), signal: AbortSignal.timeout(40000) });
    } catch (e) { throw new Error(e.name === 'TimeoutError' ? 'The call timed out. A timeout is an error, not a no.' : 'The server could not be reached.'); }
    try { data = await r.json(); } catch { throw new Error('The server returned an unreadable response.'); }
    if (!r.ok) throw new Error(data.needs_human ? 'Log in to /jev to run this demo.' : (data.error || 'Jev could not answer.'));
    data.rtt = Math.round(performance.now() - t0);
    show(data);
    const p = data.pick;
    flow.answered({
      label: `${data.pack.length} in pack, ${data.pool.length} picked`,
      summary: `is_draft ${pct(data.is_draft)}`,
      decision: p?.choice ? `pick ${p.choice}` : 'not a pick',
      fire: !!p?.choice, b: p?.choice ? 'yes' : 'no', ms: data.elapsed_ms, rtt: data.rtt,
      action: p?.choice || 'nothing to pick',
    });
  } catch (e) { flow.failed(e.message); err(e.message); }
  finally { $('run').disabled = false; $('run').textContent = 'Read the screen'; }
};

// ---------- drawing the answer
const signed = x => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(1)}`;
const pRow = (name, p, sub) => {
  const li = el('li', 'k-row');
  li.append(el('span', '', name), el('span', `k-p ${band(p)}`, pct(p)));
  const bar = el('span', 'k-bar'); const i = el('i', band(p)); i.style.width = `${Math.round(p * 100)}%`; bar.append(i); li.append(bar);
  if (sub) li.append(el('span', 'k-sub', sub));
  return li;
};

function show(d) {
  const p = d.pick;
  const draft = d.is_draft > NO && d.pack.length >= 3;
  $('stats').innerHTML = '';
  for (const [k, v] of [['read', `${d.ms.read} ms`], ['judge', d.ms.judge ? `${d.ms.judge} ms` : '–'], ['boxes', d.ms.boxes ? `${d.ms.boxes} ms` : '–'], ['round trip', `${d.rtt} ms`], ['cost', `$${(d.cost || 0).toFixed(5)}`], ['17lands', `GIH WR for ${d.set.with_gih} of ${d.set.cards} cards`]]) {
    const s = el('span'); s.append(`${k} `, el('strong', '', v)); $('stats').append(s);
  }

  // Outlines on the screenshot: gold on the pick, dashed on the drafter's selection.
  $('boxes').innerHTML = '';
  for (const c of d.pack) {
    if (!c.box) continue;
    const isPick = p?.choice === c.name;
    const b = el('div', `dr-box${isPick ? ' pick' : ''}`);
    Object.assign(b.style, { left: `${c.box.left * 100}%`, top: `${c.box.top * 100}%`, width: `${(c.box.right - c.box.left) * 100}%`, height: `${(c.box.bottom - c.box.top) * 100}%` });
    if (isPick) b.append(el('span', '', `Jev’s pick ${signed(p.rows[0].score)}`));
    b.title = `${c.name}: ${pct(c.p)} in the pack`;
    $('boxes').append(b);
  }

  // The verdict.
  const v = $('verdict'); v.innerHTML = ''; v.classList.toggle('fire', !!p?.choice);
  if (!draft || !p?.choice) {
    v.append(el('strong', '', 'Not a draft pick'), el('span', 'note', `is_draft ${pct(d.is_draft)}, ${d.pack.length} pack cards read. Code needs is_draft above 30% and at least 3 cards.`));
  } else {
    v.append(el('strong', '', p.choice), el('span', 'note', p.rows[0].terms.map(t => `${t.name} ${signed(t.pp)}`).join(' · ')));
    if (p.data_top && p.data_top !== p.choice) v.append(el('span', 'note', `17lands alone would take ${p.data_top}.`));
    const lane = p.lane.length ? `${p.lane.map(c => COLOR[c]).join('-')}, commitment ${p.commitment.toFixed(2)}` : 'no colors yet';
    v.append(el('span', 'note', `${p.picks_made} picked · ${lane}`));
  }

  // What Jev read.
  $('read-note').textContent = `is_draft ${pct(d.is_draft)} · ${d.unsure.length} unsure`;
  $('pack').innerHTML = '';
  if (!d.pack.length) $('pack').append(el('li', 'k-empty', 'No pack cards at 70% or more.'));
  for (const c of d.pack) $('pack').append(pRow(c.name, c.p, c.types ? `${c.types}${c.cost ? ' · ' + c.cost : ''} · ${c.rarity}` : ''));
  $('pool-note').textContent = d.pool.length ? `${d.pool.length} cards` : '';
  $('pool').innerHTML = '';
  if (!d.pool.length) $('pool').append(el('li', 'k-empty', 'No picked pile on screen (or none read at 70% or more).'));
  for (const c of d.pool) $('pool').append(pRow(c.name, c.p, c.removal >= YES ? 'removal' : ''));

  // Code's table.
  $('rows').innerHTML = '';
  $('table-note').textContent = p ? 'points of win rate' : '';
  if (!p) $('rows').append(el('li', 'k-empty', 'Nothing to score.'));
  for (const r of p?.rows || []) {
    const li = el('li', `k-row dr-row${r.name === p.choice ? ' pick' : ''}`);
    li.append(el('span', '', r.name), el('span', 'k-p', signed(r.score)));
    const why = r.terms.map(t => `${t.name} ${signed(t.pp)} (${t.why})`).join(' · ');
    li.append(el('span', 'k-sub', why + (r.unsure.length ? ` · unsure: ${r.unsure.join(', ')}` : '')));
    const tags = el('span', 'k-sub dr-tags');
    tags.append(el('span', `k-tag ${band(r.removal ?? 0)}`, `removal ${r.removal == null ? '–' : pct(r.removal)}`));
    if (r.synergy != null) tags.append(el('span', `k-tag ${band(r.synergy)}`, `synergy ${pct(r.synergy)}`));
    li.append(tags);
    $('rows').append(li);
  }

  $('req').textContent = JSON.stringify(d.requests, null, 2);
  $('res').textContent = JSON.stringify({ is_draft: d.is_draft, pack: d.pack.map(c => [c.name, c.p]), pool: d.pool.map(c => [c.name, c.p]), unsure: d.unsure, pick: p, elapsed_ms: d.elapsed_ms, tokens: d.tokens }, null, 2);
}

loadSketch($('sketch'), '/jev/demos/draft/system.excalidraw').catch(e => { $('sketch').textContent = e.message; });

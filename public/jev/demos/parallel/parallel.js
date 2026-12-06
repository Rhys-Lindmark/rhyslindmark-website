// Parallel demo. One Jev call (/api/jev/customers, demo 'parallel'): two Nouls per
// source (supports? contradicts?). Code: problem 5, one vote per site, verdict, citations.
import { YES, band, $, el, pct, callJev, showApi, errorLine, createFlow, loadSketch } from '../kit/kit.js?v=kit-2';

const PRESETS = {
  bridge: {
    label: 'A bridge opening',
    claim: 'The Halvorsen Bridge opened to traffic in 1937.',
    sources: [
      ['https://harborgazette.example/archive/1937/halvorsen-opens', 'Crowds lined both shores on May 27, 1937, as the Halvorsen Bridge opened to cars for the first time. The mayor drove the first car across.'],
      ['https://www.harborgazette.example/visit/top-ten-landmarks', 'Number three on our list: the Halvorsen Bridge, opened in 1937 and still the most photographed spot in the city.'],
      ['https://civil-eng-review.example/spans/halvorsen', 'Steel work on the Halvorsen span finished in December 1936. It carried its first traffic the following May.'],
      ['https://weekendwalks.example/blog/sunset-bridges', 'We walked across the Halvorsen Bridge at sunset and grabbed tacos on the far side. Totally worth the climb.'],
    ],
  },
  library: {
    label: 'Library hours',
    claim: 'Lakeview Library is open 24 hours on weekends.',
    sources: [
      ['https://lakeviewlibrary.example/hours', 'Hours. Monday to Friday: 8 am to 10 pm. Saturday and Sunday: 9 am to 9 pm. Closed on public holidays.'],
      ['https://lakeview-news.example/2026/10/library-all-night', 'Starting this fall, Lakeview Library stays open around the clock on Saturdays and Sundays, a first for the county.'],
      ['https://studentlife.example/guides/where-to-study', 'Lakeview Library\'s 24-hour weekends are a lifesaver during finals. Bring a sweater, the second floor is cold.'],
      ['https://lakeview-news.example/2026/11/parking-changes', 'The library lot will close for repaving next month. Visitors can park on Elm Street.'],
    ],
  },
  battery: {
    label: 'Battery life',
    claim: 'Brightwave X200 headphones get 40 hours of battery life.',
    sources: [
      ['https://brightwave.example/x200/specs', 'X200 specifications. Battery: up to 30 hours with noise cancelling on, 34 hours with it off. Charging: USB-C, 10 minutes for 4 hours.'],
      ['https://soundcheck-reviews.example/x200', 'In our rundown test the X200 lasted 28 hours with noise cancelling on, a little short of Brightwave\'s 30-hour claim.'],
      ['https://www.soundcheck-reviews.example/best-headphones-2026', 'Best for battery: the Brightwave X200, which lasted 28 hours in our testing.'],
      ['https://gadgetdeals.example/x200-sale', 'Brightwave X200 now $149. Free shipping on orders over $50.'],
    ],
  },
};

const flow = createFlow($('fl-svg'), $('fl-log'), { page: 'Search app', pageSub: 'claim + results', jevSub: 'supports? contradicts?', decide: 'verify_claim()', action: 'Answer', actionSub: 'verdict + citations' });
const showError = errorLine($('error'));
const domainOf = url => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; } };

// ---- Problem 5 ----------------------------------------------------------------
function verifyClaim(sources) {
  const strength = s => Math.max(s.supports, s.contradicts);
  const best = {};
  for (const s of sources) if (!best[s.site] || strength(s) > strength(best[s.site])) best[s.site] = s;
  const kept = Object.values(best);
  const pro = kept.filter(s => s.supports >= YES).sort((a, b) => b.supports - a.supports);
  const con = kept.filter(s => s.contradicts >= YES).sort((a, b) => b.contradicts - a.contradicts);
  const verdict = pro.length && con.length ? 'contested' : pro.length >= 2 ? 'verified' : pro.length === 1 ? 'weak' : con.length ? 'refuted' : 'unknown';
  const cites = verdict === 'contested' ? [...pro, ...con] : ['verified', 'weak'].includes(verdict) ? pro : verdict === 'refuted' ? con : [];
  return { verdict, cites, kept: new Set(kept), pro, con };
}
const VERDICT_TEXT = {
  verified: 'Two or more sites support it, and none contradict it.',
  weak: 'Only one site supports it. Show it with a caution, not a check mark.',
  contested: 'Sites disagree. Show both sides.',
  refuted: 'Sites contradict it, and none support it.',
  unknown: 'No source clearly supports or contradicts it.',
};

// ---- Sources editor -------------------------------------------------------------
function sourceRow(url = '', text = '') {
  const li = el('li', 'k-row');
  const u = el('input', 'k-text'); u.type = 'url'; u.maxLength = 300; u.value = url; u.setAttribute('aria-label', 'Source URL');
  const t = el('textarea', 'k-text'); t.rows = 2; t.maxLength = 1200; t.value = text; t.setAttribute('aria-label', 'Source text');
  const rm = el('button', 'text-button', 'Remove'); rm.type = 'button'; rm.addEventListener('click', () => li.remove());
  const wrap = el('div'); wrap.append(u, t);
  li.append(wrap, rm);
  return li;
}
function loadPreset(key) {
  const p = PRESETS[key];
  $('claim').value = p.claim;
  $('sources').replaceChildren(...p.sources.map(([u, t]) => sourceRow(u, t)));
  for (const b of $('presets').querySelectorAll('button')) b.classList.toggle('active', b.dataset.k === key);
}
$('presets').append(el('span', 'note', 'Try:'), ...Object.entries(PRESETS).map(([k, p]) => { const b = el('button', 'chip', p.label); b.type = 'button'; b.dataset.k = k; b.addEventListener('click', () => loadPreset(k)); return b; }));
$('add').addEventListener('click', () => { if ($('sources').children.length < 8) $('sources').append(sourceRow('https://', '')); });

// ---- One call -------------------------------------------------------------------
async function check() {
  const claim = $('claim').value.trim();
  const rows = [...$('sources').children].map(li => ({ url: li.querySelector('input').value.trim(), text: li.querySelector('textarea').value.trim() })).filter(s => s.url && s.text);
  if (!claim || !rows.length) return showError('Add a claim and at least one source.');
  if (rows.some(s => !domainOf(s.url))) return showError('Each source needs a full URL, like https://site.example/page.');
  $('check').disabled = true;
  flow.sent(claim, rows.length * 2);
  try {
    const data = await callJev({ demo: 'parallel', claim, sources: rows });
    showError('');
    const sources = rows.map((s, i) => ({ ...s, n: i + 1, site: domainOf(s.url), supports: data.answers[`s${i + 1}_supports`], contradicts: data.answers[`s${i + 1}_contradicts`] }));
    const r = verifyClaim(sources);
    render(sources, r);
    flow.answered({ label: claim, summary: `${r.pro.length} pro · ${r.con.length} con`, decision: `${r.verdict} · ${r.cites.length} cited`, fire: r.verdict !== 'unknown', b: r.verdict === 'unknown' ? 'unsure' : 'yes', ms: data.elapsed_ms, rtt: data.rtt, action: r.verdict.toUpperCase() });
    showApi($('req'), $('res'), data);
  } catch (e) { flow.failed(e.message); showError(e.message); }
  $('check').disabled = false;
}

function render(sources, r) {
  const v = $('verdict');
  v.className = `k-verdict${['verified', 'weak'].includes(r.verdict) ? ' fire' : ''}`;
  v.replaceChildren(el('strong', '', r.verdict), el('p', 'note', VERDICT_TEXT[r.verdict]), el('span', 'note', `${r.kept.size} site${r.kept.size === 1 ? '' : 's'} voted · ${r.pro.length} pro · ${r.con.length} con`));
  $('cites').replaceChildren(...(r.cites.length ? r.cites.map(s => {
    const li = el('li', 'k-row');
    const a = el('a', '', s.site); a.href = s.url; a.rel = 'nofollow';
    const pro = r.pro.includes(s);
    li.append(a, el('span', `k-tag ${pro ? 'yes' : 'alert'}`, pro ? `supports ${pct(s.supports)}` : `contradicts ${pct(s.contradicts)}`), el('span', 'k-sub', s.text));
    return li;
  }) : [el('li', 'k-empty', 'Nothing to cite.')]));
  $('table').replaceChildren(...sources.map(s => {
    const li = el('li', 'k-row');
    const kept = r.kept.has(s);
    const twin = !kept && [...r.kept].find(k => k.site === s.site);
    li.append(el('span', '', `${s.n}. ${s.site}`), el('span', `k-tag ${kept ? 'on' : ''}`, kept ? 'votes' : 'same site'));
    for (const [k, name] of [['supports', 'supports'], ['contradicts', 'contradicts']]) {
      const row = el('span', 'k-sub'); row.append(el('span', `k-p ${band(s[k])}`, `${name} ${s[k].toFixed(2)}`));
      const bar = el('span', 'k-bar'); const fill = el('i', band(s[k])); fill.style.width = `${s[k] * 100}%`; bar.append(fill);
      li.append(row, bar);
    }
    if (twin) li.append(el('span', 'k-sub', `Not counted: source ${twin.n} is from the same site, with a signal at least as strong.`));
    return li;
  }));
}

$('check').addEventListener('click', check);
loadPreset('bridge');
loadSketch($('sketch'), '/jev/demos/parallel/system.excalidraw').catch(e => { $('sketch').textContent = e.message; });

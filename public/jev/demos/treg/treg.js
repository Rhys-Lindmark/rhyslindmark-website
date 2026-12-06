// Treg demo. Two Jev calls (/api/jev/customers): 'treg_src' asks one Noul per paid
// data source; 'treg' asks one Noul per returned record. Code: problems 8 and 7.
import { YES, NO, band, $, el, pct, callJev, showApi, errorLine, createFlow, loadSketch } from '../kit/kit.js?v=kit-2';

// Same catalog as functions/_lib/customer-demos.js (TREG_SOURCES); prices in cents.
const SOURCES = {
  work_email: ['Work Email Finder', 4], mobile: ['Mobile Phone Lookup', 12], career: ['Career History', 6], github: ['GitHub Activity', 1],
  funding: ['Startup Funding', 5], property: ['Property Records', 9], social: ['Social Profiles', 3], news: ['News Mentions', 2],
};
const NEEDS = [
  ['Work email', 'Dana Reyes\'s work email address and current job title'],
  ['Phone', 'a mobile number to reach Sam Patel'],
  ['Engineer', 'what programming languages this engineer actually writes'],
  ['Founder', 'how much money this founder\'s company has raised, and from whom'],
];
const PEOPLE = {
  dana: {
    label: 'Dana Reyes',
    query: { name: 'Dana Reyes', email: 'dana@lumenpay.example', phone: '', note: 'VP Engineering at a payments startup in San Francisco' },
    cands: [
      { source: 'Work Email Finder', name: 'Dana Reyes', email: 'Dana@LumenPay.example', title: 'VP Engineering', company: 'LumenPay', location: 'San Francisco, CA' },
      { source: 'Career History', name: 'D. Reyes', title: 'VP of Eng', company: 'LumenPay', location: 'San Francisco Bay Area' },
      { source: 'Social Profiles', name: 'Dana Reyes-Ortiz', title: 'Engineering leader, payments', location: 'Oakland, CA' },
      { source: 'Mobile Phone Lookup', name: 'Dana Reyes', phone: '+1 (512) 555-0143', title: 'Registered nurse', location: 'Austin, TX' },
      { source: 'GitHub Activity', name: 'Dana R.', company: 'LumenPay', location: 'SF' },
      { source: 'Property Records', name: 'Dana M. Reyes', location: 'Sacramento, CA' },
    ],
  },
  sam: {
    label: 'Sam Patel (name only)',
    query: { name: 'Sam Patel', email: '', phone: '', note: 'product manager in Seattle, used to work at Northwind' },
    cands: [
      { source: 'Career History', name: 'Sam Patel', title: 'Senior Product Manager', company: 'Contoso (prev. Northwind)', location: 'Seattle, WA' },
      { source: 'Career History', name: 'Samir Patel', title: 'Product Manager', company: 'Northwind', location: 'Seattle, WA' },
      { source: 'Mobile Phone Lookup', name: 'S. Patel', phone: '206.555.0117', location: 'Seattle, WA' },
      { source: 'Social Profiles', name: 'Sam Patel', title: 'Dentist', location: 'Chicago, IL' },
      { source: 'Social Profiles', name: 'Sam Patel', title: 'Product at Fabrikam', location: 'Bellevue, WA' },
    ],
  },
};

const flow = createFlow($('fl-svg'), $('fl-log'), { page: 'People API', pageSub: 'query → profile', jevSub: 'sources? same person?', decide: 'plan · match', action: 'Profile', actionSub: '$0.07' });
const err1 = errorLine($('error1')), err2 = errorLine($('error2'));
let srcP = null;   // {id: p} from the last plan call

// ---- Problem 8: plan the lookups -----------------------------------------------
function planLookups(ps, budget) {
  const rows = Object.entries(ps).map(([id, p]) => ({ id, name: SOURCES[id][0], cents: SOURCES[id][1], p }));
  const order = rows.filter(r => r.p > NO).sort((a, b) => (a.p >= YES ? 0 : 1) - (b.p >= YES ? 0 : 1) || b.p - a.p || a.cents - b.cents || a.name.localeCompare(b.name));
  const picked = []; let spent = 0;
  for (const r of order) if (spent + r.cents <= budget) { picked.push(r.id); spent += r.cents; }
  const why = {};
  for (const r of rows) why[r.id] = picked.includes(r.id) ? 'call' : r.p <= NO ? 'no: never call' : 'over budget';
  return { picked, spent, why, rows };
}
function renderPlan() {
  if (!srcP) return;
  const budget = Number($('budget').value);
  const { picked, spent, why, rows } = planLookups(srcP, budget);
  $('sources').replaceChildren(...rows.sort((a, b) => b.p - a.p).map(r => {
    const li = el('li', 'k-row');
    li.append(el('span', '', `${r.name} · ${r.cents}¢`), el('span', `k-tag ${why[r.id] === 'call' ? 'on' : why[r.id].startsWith('no') ? 'no' : 'unsure'}`, why[r.id]));
    const s = el('span', 'k-sub'); s.append(el('span', `k-p ${band(r.p)}`, `p = ${r.p.toFixed(2)} · ${band(r.p) === 'unsure' ? 'not sure' : band(r.p)}`));
    const bar = el('span', 'k-bar'); const f = el('i', band(r.p)); f.style.width = `${r.p * 100}%`; bar.append(f);
    li.append(s, bar);
    return li;
  }));
  const out = $('plan-out');
  out.className = `k-verdict${picked.length ? ' fire' : ''}`;
  out.replaceChildren(el('strong', '', picked.length ? `Call ${picked.length}` : 'Call nothing'), el('p', 'note', picked.length ? picked.map(id => SOURCES[id][0]).join(' → ') : 'No source is likely to have it within this budget.'));
  $('plan-note').textContent = `${spent}¢ of ${budget}¢`;
  return { picked, spent };
}
async function plan() {
  const need = $('need').value.trim();
  if (need.length < 5) return err1('Describe what you need to find.');
  $('plan').disabled = true;
  flow.sent(need, Object.keys(SOURCES).length);
  try {
    const data = await callJev({ demo: 'treg_src', need });
    err1('');
    srcP = Object.fromEntries(Object.keys(SOURCES).map(id => [id, data.answers[`src_${id}`]]));
    const { picked, spent } = renderPlan();
    const yes = Object.values(srcP).filter(p => p >= YES).length;
    flow.answered({ label: need, summary: `${yes} of ${Object.keys(SOURCES).length} likely`, decision: `call ${picked.length} · ${spent}¢`, fire: picked.length > 0, b: picked.length ? 'yes' : 'no', ms: data.elapsed_ms, rtt: data.rtt, action: `${picked.length} lookups, ${spent}¢` });
    showApi($('req'), $('res'), data);
  } catch (e) { flow.failed(e.message); err1(e.message); }
  $('plan').disabled = false;
}

// ---- Problem 7: same person? ---------------------------------------------------
const normPhone = s => { const d = String(s || '').replace(/\D/g, ''); return d.length === 11 && d[0] === '1' ? d.slice(1) : d; };
const norm = s => String(s || '').trim().toLowerCase();
function matchPerson(q, cands) {
  const groups = {};
  for (const c of cands) {
    const key = norm(c.email) ? `email:${norm(c.email)}` : normPhone(c.phone) ? `phone:${normPhone(c.phone)}` : `name:${norm(c.name)}`;
    const hard = (norm(q.email) && norm(c.email) === norm(q.email)) || (normPhone(q.phone) && normPhone(c.phone) === normPhone(q.phone));
    const score = hard ? 1 : c.p;
    const g = groups[key] ||= { key, score: -1, hard: false, members: [] };
    g.members.push(c);
    if (score > g.score) { g.score = score; g.hard = !!hard; }
  }
  const ranked = Object.values(groups).sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  const [best, second] = ranked;
  let verdict;
  if (!best || best.score < YES) verdict = 'no_match';
  else if (second && second.score >= YES && !(best.hard && !second.hard)) verdict = 'ambiguous';
  else verdict = 'match';
  return { verdict, ranked, best: verdict === 'match' ? best : null };
}
let person = 'dana';
function loadPerson(k) {
  person = k;
  const p = PEOPLE[k];
  for (const f of ['name', 'email', 'phone', 'note']) $(`q-${f}`).value = p.query[f];
  $('cands').replaceChildren(...p.cands.map((c, i) => {
    const li = el('li', 'k-row');
    const lab = el('label', 'inline'); const box = el('input'); box.type = 'checkbox'; box.checked = true; box.dataset.i = i;
    lab.append(box, el('strong', '', ` ${c.name}`));
    li.append(lab, el('span', 'k-tag', c.source), el('span', 'k-sub', [c.title, c.company, c.location, c.email, c.phone].filter(Boolean).join(' · ')));
    li.append(el('span', 'k-sub k-ans', ''));
    return li;
  }));
  for (const b of $('people').querySelectorAll('button')) b.classList.toggle('active', b.dataset.k === k);
}
async function match() {
  const q = Object.fromEntries(['name', 'email', 'phone', 'note'].map(f => [f, $(`q-${f}`).value.trim()]));
  const on = [...$('cands').querySelectorAll('input[type=checkbox]')].filter(b => b.checked).map(b => Number(b.dataset.i));
  const cands = on.map(i => ({ ...PEOPLE[person].cands[i], i }));
  if (!q.name || !cands.length) return err2('Add a name and keep at least one record.');
  $('match').disabled = true;
  flow.sent(q.name, cands.length);
  try {
    const data = await callJev({ demo: 'treg', query: q, candidates: cands.map(({ i, ...c }) => c) });
    err2('');
    cands.forEach((c, n) => { c.p = data.answers[`same_${n + 1}`]; });
    const r = matchPerson(q, cands);
    renderMatch(q, cands, r);
    flow.answered({ label: `${q.name}: ${cands.length} records`, summary: cands.map(c => c.p.toFixed(2)).join(' '), decision: r.verdict === 'match' ? `match: ${r.best.key}` : r.verdict, fire: r.verdict === 'match', b: r.verdict === 'match' ? 'yes' : 'unsure', ms: data.elapsed_ms, rtt: data.rtt, action: r.verdict === 'match' ? r.best.members[0].name : r.verdict });
    showApi($('req'), $('res'), data);
  } catch (e) { flow.failed(e.message); err2(e.message); }
  $('match').disabled = false;
}
function renderMatch(q, cands, r) {
  const rows = [...$('cands').children];
  for (const c of cands) rows[c.i].querySelector('.k-ans').replaceChildren(el('span', `k-p ${band(c.p)}`, `Jev: same person ${pct(c.p)}`));
  const out = $('match-out');
  out.className = `k-verdict${r.verdict === 'match' ? ' fire' : ''}`;
  const text = { match: `One person: ${r.best?.members.map(m => m.source).join(' + ')}.${r.best?.hard ? ' Anchored by an exact email or phone match.' : ''}`, ambiguous: 'Two or more different identities look right. Ask the caller for one more detail instead of guessing.', no_match: 'No record is likely to be this person.' }[r.verdict];
  out.replaceChildren(el('strong', '', r.verdict), el('p', 'note', text));
  const alsoYes = r.verdict === 'match' ? r.ranked.filter(g => g !== r.best && g.score >= YES) : [];
  if (alsoYes.length) out.append(el('p', 'note', `Jev also says yes to ${alsoYes.map(g => g.members.filter(m => m.p >= YES).map(m => `${m.name} (${m.source})`).join(', ')).join('; ')}: no email or phone to anchor them, so the exact match wins and they can be merged in.`));
  $('idents').replaceChildren(...r.ranked.map(g => {
    const li = el('li', 'k-row');
    li.append(el('span', 'k-p', g.key), el('span', `k-tag ${g.hard ? 'on' : band(g.score)}`, g.hard ? 'exact match · 1.00' : `best ${g.score.toFixed(2)}`), el('span', 'k-sub', g.members.map(m => `${m.name} (${m.source}, Jev ${pct(m.p)})`).join(' · ')));
    return li;
  }));
}

// ---- Wire up --------------------------------------------------------------------
$('needs').append(el('span', 'note', 'Try:'), ...NEEDS.map(([label, text]) => { const b = el('button', 'chip', label); b.type = 'button'; b.addEventListener('click', () => { $('need').value = text; for (const x of $('needs').querySelectorAll('button')) x.classList.toggle('active', x === b); }); return b; }));
$('need').value = NEEDS[0][1];
$('needs').querySelector('button').classList.add('active');
$('people').append(el('span', 'note', 'Try:'), ...Object.entries(PEOPLE).map(([k, p]) => { const b = el('button', 'chip', p.label); b.type = 'button'; b.dataset.k = k; b.addEventListener('click', () => loadPerson(k)); return b; }));
loadPerson('dana');
$('plan').addEventListener('click', plan);
$('match').addEventListener('click', match);
$('budget').addEventListener('input', () => { $('budget-v').textContent = `${$('budget').value}¢`; renderPlan(); });
loadSketch($('sketch'), '/jev/demos/treg/system.excalidraw').catch(e => { $('sketch').textContent = e.message; });

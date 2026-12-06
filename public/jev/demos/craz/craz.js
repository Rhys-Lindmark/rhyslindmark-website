// Jev Focus demo (/jev/demos/craz). One Jev call (/api/jev/customers, demo 'focus'):
// six Nouls about one window next to your goal. Code: the menu-bar truth table,
// the same as `verdict` in the macOS app (app/JevFocus.swift).
import { band, $, el, pct, callJev, showApi, errorLine, createFlow, pool } from '../kit/kit.js?v=kit-2';

const GOAL = 'DevRel for TypeSafe: learning who builds with their Jev model and making demos for them';
const DISTRACTIONS = { social_feed: 'A social feed', video: 'Video for fun', game: 'A game', news: 'News', shopping: 'Shopping' };
const CHROME = 'Google Chrome';
// [label, app, title, url, what a typical blocklist says]
const PRESETS = [
  ['Your code', 'Cursor', 'craz.js — rhyslindmark-website', '', 'allowed'],
  ['TypeSafe docs', CHROME, 'Patterns - TypeSafe Docs', 'https://docs.typesafe.ai/go/patterns', 'allowed'],
  ['X search', CHROME, '"typesafe jev" - Search / X', 'https://x.com/search?q=typesafe%20jev', 'blocked'],
  ['X home', CHROME, 'Home / X', 'https://x.com/home', 'blocked'],
  ['HN thread', CHROME, 'Show HN: Jev answers yes/no questions with odds | Hacker News', 'https://news.ycombinator.com/item?id=4211', 'blocked'],
  ['r/nba', CHROME, 'r/nba', 'https://www.reddit.com/r/nba/', 'blocked'],
  ['DSPy talk', CHROME, 'Building a classifier with DSPy - YouTube', 'https://www.youtube.com/watch?v=dspy', 'blocked'],
  ['Highlights', CHROME, 'Lakers vs Celtics Full Game Highlights - YouTube', 'https://www.youtube.com/watch?v=abc', 'blocked'],
  ['Wordle', CHROME, 'Wordle - The New York Times', 'https://www.nytimes.com/games/wordle/index.html', 'blocked'],
  ['Gmail', CHROME, 'Inbox (3) - Gmail', 'https://mail.google.com/mail/u/0/#inbox', 'allowed'],
  ['The bank', CHROME, 'Chase Online - Account Summary', 'https://secure.chase.com/web/auth/dashboard', 'allowed'],
  ['Amazon', CHROME, 'Amazon.com: Sony WH-1000XM6 Headphones', 'https://www.amazon.com/dp/B0F', 'blocked'],
];

const flow = createFlow($('fl-svg'), $('fl-log'), { page: 'Jev Focus', pageSub: 'goal + front window', jevSub: 'on task? a distraction?', decide: 'verdict()', action: 'Menu bar', actionSub: 'dot + odds' });
const showError = errorLine($('error'));

// ---- The color (same as the app) ------------------------------------------------
// The number is the odds the window isn't for your goal. The distraction
// questions say why; they don't change the color.
const GREEN_BELOW = 0.33, RED_FROM = 0.66;
const VERDICTS = {
  working: ['🟢', 'Working'],
  unclear: ['⚪️', "Can't tell"],
  procrastinating: ['🔴', 'Procrastinating'],
};
function verdict(a) {
  const worst = Object.keys(DISTRACTIONS).map(k => [k, a[k]]).sort((x, y) => y[1] - x[1])[0];
  const off = 1 - a.on_task;
  const v = off < GREEN_BELOW ? 'working' : off >= RED_FROM ? 'procrastinating' : 'unclear';
  return { v, worst, odds: Math.round(off * 100) };
}

// ---- Inputs -----------------------------------------------------------------------
function load(i) {
  const [, app, title, url] = PRESETS[i];
  $('app').value = app; $('title').value = title; $('url').value = url;
  for (const b of $('presets').querySelectorAll('button')) b.classList.toggle('active', +b.dataset.i === i);
}
$('presets').append(el('span', 'note', 'Try:'), ...PRESETS.map(([label], i) => { const b = el('button', 'chip', label); b.type = 'button'; b.dataset.i = i; b.addEventListener('click', () => { load(i); ask(); }); return b; }));
for (const id of ['app', 'title', 'url']) $(id).addEventListener('input', () => { for (const b of $('presets').querySelectorAll('button')) b.classList.remove('active'); });

const windowFrom = (app, title, url) => ({ app: app.trim(), title: title.trim(), url: url.trim() });
const label = w => w.title || w.app;

async function judge(goal, w) {
  const data = await callJev({ demo: 'focus', goal, app: w.app, title: w.title, url: w.url });
  return { data, ...verdict(data.answers) };
}

// ---- One window -------------------------------------------------------------------
async function ask() {
  const goal = $('goal').value.trim();
  const w = windowFrom($('app').value, $('title').value, $('url').value);
  if (goal.length < 3) return showError('Say what you\'re working on first.');
  if (!w.app) return showError('Add the app\'s name, like Google Chrome.');
  $('ask').disabled = true;
  flow.sent(label(w), 6);
  try {
    const r = await judge(goal, w);
    showError('');
    render(r);
    const [dot, words] = VERDICTS[r.v];
    flow.answered({ label: label(w), summary: `on task ${r.data.answers.on_task.toFixed(2)}`, decision: `${dot} ${words}`, fire: true, b: band(r.data.answers.on_task), ms: r.data.elapsed_ms, rtt: r.data.rtt, action: `${dot} ${r.odds}%` });
    showApi($('req'), $('res'), r.data);
  } catch (e) { flow.failed(e.message); showError(e.message); }
  $('ask').disabled = false;
}

function render({ data, v, worst, odds }) {
  const [dot, words] = VERDICTS[v];
  $('mb-item').textContent = `${dot} ${odds}%`;
  const box = $('verdict');
  box.className = `k-verdict${v === 'procrastinating' ? ' fire' : ''}`;
  box.replaceChildren(el('span', 'big', `${dot} ${odds}%`), el('strong', '', words), el('p', 'note', `${odds}% odds this window isn't for your goal.${worst[1] >= 0.5 ? ` It looks like ${DISTRACTIONS[worst[0]].toLowerCase()} (${pct(worst[1])}).` : ''}`));
  for (const tr of $('tt').querySelectorAll('tbody tr')) tr.classList.toggle('on', tr.dataset.v === v);
  const rows = [['on_task', 'Part of your goal?'], ...Object.entries(DISTRACTIONS).map(([k, t]) => [k, `${t}?`])];
  $('answers').replaceChildren(...rows.map(([k, text]) => {
    const p = data.answers[k];
    const li = el('li', 'k-row');
    li.append(el('span', '', text), el('span', `k-p ${band(p)}`, p.toFixed(2)));
    const bar = el('span', 'k-bar'); const fill = el('i', band(p)); fill.style.width = `${p * 100}%`; bar.append(fill);
    li.append(bar);
    return li;
  }));
}

// ---- Every example ------------------------------------------------------------------
async function runAll() {
  const goal = $('goal').value.trim();
  if (goal.length < 3) return showError('Say what you\'re working on first.');
  $('all').disabled = true; $('ask').disabled = true;
  $('all-wrap').hidden = false;
  const body = $('all-table').querySelector('tbody');
  body.replaceChildren(...PRESETS.map(([name, app, title, , block]) => {
    const tr = el('tr');
    const c = el('td'); c.append(el('span', '', name), el('span', 'k-sub', title || app));
    tr.append(c, el('td', '', block === 'blocked' ? '⛔ blocked' : '✓ allowed'), el('td', 'note', '…'), el('td', 'note', ''), el('td', 'note', ''));
    return tr;
  }));
  let failed = 0;
  await pool(PRESETS, 4, async ([, app, title, url], i) => {
    const w = windowFrom(app, title, url);
    const tds = body.children[i].children;
    flow.sent(label(w), 6);
    try {
      const r = await judge(goal, w);
      const a = r.data.answers;
      const [dot, words] = VERDICTS[r.v];
      tds[2].className = `k-p ${band(a.on_task)}`; tds[2].textContent = a.on_task.toFixed(2);
      tds[3].className = 'note'; tds[3].textContent = r.worst[1] >= 0.15 ? `${DISTRACTIONS[r.worst[0]]} ${pct(r.worst[1])}` : 'none';
      tds[4].className = ''; tds[4].textContent = `${dot} ${words}`;
      flow.answered({ label: label(w), summary: `on task ${a.on_task.toFixed(2)}`, decision: `${dot} ${words}`, fire: true, b: band(a.on_task), ms: r.data.elapsed_ms, rtt: r.data.rtt, action: `${dot} ${r.odds}%` });
    } catch (e) {
      failed++; flow.failed(e.message);
      tds[2].textContent = 'error'; tds[4].textContent = '⚠︎ error, not a no';
    }
  });
  showError(failed ? `${failed} call${failed === 1 ? '' : 's'} failed. Errors are shown as errors, never as a no.` : '');
  $('all').disabled = false; $('ask').disabled = false;
}

$('ask').addEventListener('click', ask);
$('all').addEventListener('click', runAll);
$('goal').value = GOAL;
load(3);

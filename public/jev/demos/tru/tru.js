// Tru: any web page, every sentence, with Jev's odds. The server
// (/api/jev/tru, functions/_lib/tru.js) fetches the page and asks Jev; this
// page shows the reading copy it returns, colored by whichever question is
// picked, and adds up the answers. Code, not Jev, picks the cutoffs.
const API = '/api/jev/tru';
const TURNSTILE_SITEKEY = '0x4AAAAAAFoxX_DwyD2--6xP';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const EXAMPLES = [
  ['Attention Is All You Need', 'https://arxiv.org/abs/1706.03762', 'arXiv paper'],
  ['miR-146a and memory', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7106595/', 'PubMed Central'],
  ['In Continued Defense of EA', 'https://www.astralcodexten.com/p/in-continued-defense-of-effective', 'Substack'],
  ['How to Do Great Work', 'https://paulgraham.com/greatwork.html', 'essay'],
  ['Pickleball', 'https://en.wikipedia.org/wiki/Pickleball', 'Wikipedia'],
];

// The four sentence questions: what counts as flagged, and how to say it.
const SENT_UI = {
  true: { label: 'True', flag: p => p < 70, strength: p => (70 - p) / 70, count: n => `${n} not clearly true`, top: 'Least likely true', low: true },
  disputed: { label: 'Disputed', flag: p => p >= 70, strength: p => (p - 50) / 50, count: n => `${n} disputed`, top: 'Most disputed' },
  evidence: { label: 'Gives evidence', flag: p => p >= 70, strength: p => (p - 50) / 50, count: n => `${n} with numbers or sources`, top: 'Most specific' },
  opinion: { label: 'Opinion', flag: p => p >= 70, strength: p => (p - 50) / 50, count: n => `${n} opinions`, top: 'Most opinionated' },
};
const KIND_LABELS = {
  news_report: 'News report', opinion: 'Opinion piece', research_paper: 'Research paper', explainer: 'Explainer or review',
  reference: 'Reference page', personal: 'Personal post', marketing: 'Marketing',
};
// The page questions; `bad` ones are worth a warning color when likely.
const PAGE_UI = [
  ['headline', 'The body supports the title'],
  ['sources', 'Names its sources'],
  ['overclaims', 'Main conclusion outruns its evidence', true],
  ['one_sided', 'Gives only one side', true],
  ['error', 'Gets a fact wrong that matters', true],
  ['selling', 'Selling something', true],
  ['peer_reviewed', 'Peer-reviewed paper'],
  ['ai_written', 'Written by an AI', true],
];

const view = { data: null, lens: 'true', open: null };

// ---------- input ----------
function setTab(paste) {
  $('tab-url').setAttribute('aria-pressed', String(!paste));
  $('tab-paste').setAttribute('aria-pressed', String(paste));
  $('by-url').hidden = paste;
  $('by-paste').hidden = !paste;
  (paste ? $('text') : $('url')).focus();
}
$('tab-url').addEventListener('click', () => setTab(false));
$('tab-paste').addEventListener('click', () => setTab(true));

$('examples').innerHTML = EXAMPLES.map(([t, u, k]) => `<button class="chip" type="button" data-url="${esc(u)}">${esc(t)} <span class="note">${esc(k)}</span></button>`).join('');
$('examples').addEventListener('click', e => {
  const b = e.target.closest('[data-url]');
  if (!b) return;
  setTab(false);
  $('url').value = b.dataset.url;
  check({ url: b.dataset.url });
});
$('by-url').addEventListener('submit', e => { e.preventDefault(); check({ url: $('url').value.trim() }); });
$('by-paste').addEventListener('submit', e => {
  e.preventDefault();
  const text = $('text').value.trim();
  if (text.length < 300) return showError('Paste at least a few paragraphs.');
  check({ text, url: $('paste-url').value.trim() || undefined, title: view.pasteTitle || undefined });
});

function showError(msg, canPaste) {
  const el = $('error');
  el.hidden = !msg;
  if (canPaste) msg = msg.replace(/\s*Paste the text instead\.?$/, '');
  el.innerHTML = msg ? esc(msg) + (canPaste ? ' <button class="text-button" type="button" id="to-paste">Paste the text instead</button>' : '') : '';
  $('to-paste')?.addEventListener('click', () => { $('paste-url').value = $('url').value; setTab(true); });
}

function busy(on, what) {
  for (const id of ['go', 'go-paste']) $(id).disabled = on;
  for (const b of $('examples').querySelectorAll('button')) b.disabled = on;
  if (on) {
    $('result').hidden = false;
    $('head').innerHTML = `<p class="note">${esc(what)}</p>`;
    $('reader').innerHTML = '<div class="skel"></div>'.repeat(6);
    $('page-card').innerHTML = $('sent-card').innerHTML = '';
    $('meta').textContent = '';
  }
}

// ---------- the human check, only when the server asks ----------
// The same Turnstile widget and site key as Wiki Odds. A pass earns a signed
// cookie, so it's asked about once a session.
const human = {
  widget: null, loaded: null,
  load() {
    this.loaded ||= new Promise((res, rej) => {
      window.truTurnstile = res;
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=truTurnstile&render=explicit';
      s.async = true; s.onerror = () => rej(new Error('The human check could not load.'));
      document.head.append(s);
    });
    return this.loaded;
  },
  async get() {
    await this.load();
    const box = $('human-check');
    box.hidden = false;
    return new Promise((resolve, reject) => {
      if (this.widget !== null) { try { window.turnstile.remove(this.widget); } catch {} }
      this.widget = window.turnstile.render(box, {
        sitekey: TURNSTILE_SITEKEY, action: 'jev_check', theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
        callback: t => { box.hidden = true; resolve(t); },
        'error-callback': () => reject(new Error('The human check failed. Reload to try again.')),
      });
    });
  },
};

async function callApi(input) {
  let payload = input;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), credentials: 'same-origin' });
    const data = await r.json().catch(() => ({ error: `Tru answered HTTP ${r.status}.` }));
    if (r.ok) return data;
    if (data.needs_human && attempt === 0) {
      $('head').innerHTML = '<p class="note">One quick check that you’re a person, then Jev reads the page.</p>';
      payload = { ...input, verification_token: await human.get() };
      $('head').innerHTML = `<p class="note">${input.text ? 'Jev is reading every sentence…' : 'Fetching the page, then Jev reads every sentence…'}</p>`;
      continue;
    }
    throw Object.assign(new Error(data.error || `HTTP ${r.status}`), { data });
  }
}

async function check(input) {
  showError('');
  if (input.url && !/^https?:\/\//i.test(input.url)) input.url = `https://${input.url}`;
  busy(true, input.text ? 'Jev is reading every sentence…' : 'Fetching the page, then Jev reads every sentence…');
  let data;
  try {
    data = await callApi(input);
  } catch (e) {
    busy(false);
    $('result').hidden = true;
    $('human-check').hidden = true;
    showError(e.message, e.data?.can_paste);
    return;
  }
  busy(false);
  view.data = data; view.open = null;
  if (input.url && !input.text) history.replaceState(null, '', `?url=${encodeURIComponent(input.url)}`);
  render();
}

// ---------- the result ----------
const answered = () => view.data.sentences.map((s, i) => [s, i]).filter(([s]) => s.p);
const qIndex = id => view.data.questions.indexOf(id);

function render() {
  const d = view.data;
  const bits = [d.site, d.byline, d.date && d.date.slice(0, 10), d.journal].filter(Boolean).map(esc);
  $('head').innerHTML = `<h2 class="tru-title">${d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">${esc(d.title)}</a>` : esc(d.title)}</h2>
    <p class="note">${bits.join(' · ')}${d.pasted ? `${bits.length ? ' · ' : ''}pasted text` : ''}</p>`;
  renderReader();
  renderPage();
  renderSentences();
  const n = answered().length;
  $('meta').innerHTML = `${d.cached ? 'Cached answers' : `${d.calls} Jev calls, ${(d.ms / 1000).toFixed(1)} s`} · ${(n * d.questions.length + 9).toLocaleString()} questions · ${Math.round(d.usage.tokens / 1000)}k tokens · $${d.usage.cost.toFixed(4)}${d.truncated ? ' · long page: Tru read the first part' : ''}`;
  $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderReader() {
  const d = view.data, q = qIndex(view.lens), ui = SENT_UI[view.lens];
  let html = '', section = -1, paragraph = -1;
  d.sentences.forEach((s, i) => {
    if (s.section !== section) {
      if (paragraph !== -1) html += '</p>';
      paragraph = -1; section = s.section;
      if (section > 0) html += `<h3>${esc(d.sections[section])}</h3>`;
    }
    if (s.paragraph !== paragraph) { if (paragraph !== -1) html += '</p>'; html += '<p>'; paragraph = s.paragraph; }
    if (!s.p) { html += `<span class="frag">${esc(s.text)}</span> `; return; }
    const v = s.p[q];
    const flagged = ui.flag(v);
    const style = flagged ? ` style="--s:${Math.max(0.25, Math.min(1, ui.strength(v))).toFixed(2)}"` : '';
    html += `<span class="s${flagged ? ' on' : ''}" data-i="${i}" tabindex="0"${style}>${esc(s.text)}</span> `;
  });
  if (paragraph !== -1) html += '</p>';
  $('reader').dataset.lens = view.lens;
  $('reader').innerHTML = html;
}

function bar(v, cls = '') { return `<div class="k-bar"><i class="${cls}" style="width:${Math.max(v, 1)}%"></i></div>`; }
const tone = (v, bad) => (v >= 70 ? (bad ? 'alert' : 'yes') : v < 30 ? 'no' : 'unsure');

function renderPage() {
  const { kinds, yes } = view.data.page;
  const [k, kp] = kinds[0];
  const runner = kinds[1][1] >= 20 ? ` <span class="note">or ${esc(KIND_LABELS[kinds[1][0]].toLowerCase())}, ${kinds[1][1]}%</span>` : '';
  $('page-card').innerHTML = `<h4>The page as a whole</h4>
    <div class="k-verdict"><strong>${esc(KIND_LABELS[k])}</strong><span class="k-p">${kp}%</span>${runner}</div>
    <ul class="k-list">${PAGE_UI.map(([id, label, bad]) => {
      const v = yes[id], t = tone(v, bad);
      return `<li class="k-row"><span>${esc(label)}</span><span class="k-p ${t === 'alert' ? 'alert' : t}">${v}%</span>${bar(v, t === 'alert' ? 'alert' : t)}</li>`;
    }).join('')}</ul>`;
}

function renderSentences() {
  const list = answered(), n = list.length, total = view.data.sentences.length;
  const rows = Object.entries(SENT_UI).map(([id, ui]) => {
    const q = qIndex(id);
    const mean = Math.round(list.reduce((a, [s]) => a + s.p[q], 0) / n);
    const flagged = list.filter(([s]) => ui.flag(s.p[q])).length;
    const on = view.lens === id;
    return `<button type="button" class="srow lens-${id}${on ? ' on' : ''}" data-lens="${id}" aria-pressed="${on}">
      <span class="sr-l">${ui.label}</span><span class="k-p">${mean}% avg</span>
      ${bar(mean)}
      <span class="sr-n">${ui.count(flagged)}</span></button>${on ? detail(id, q) : ''}`;
  }).join('');
  $('sent-card').innerHTML = `<h4>Every sentence</h4>
    <p class="note tight">Jev read ${n === total ? `all ${n}` : `${n} full sentences of ${total} pieces of text`} and answered four questions about each. Pick a question to color the text by it; click any sentence for its answers.</p>${rows}`;
}

function detail(id, q) {
  const ui = SENT_UI[id];
  const sorted = answered().sort((a, b) => (ui.low ? a[0].p[q] - b[0].p[q] : b[0].p[q] - a[0].p[q])).slice(0, 5);
  return `<div class="sdetail"><h4>${ui.top}</h4><ol>${sorted.map(([s, i]) => `<li><button type="button" class="sent-link" data-focus="${i}"><span class="k-p">${s.p[q]}%</span> ${esc(s.text.length > 200 ? `${s.text.slice(0, 197)}…` : s.text)}</button></li>`).join('')}</ol></div>`;
}

$('sent-card').addEventListener('click', e => {
  const lens = e.target.closest('[data-lens]');
  if (lens) { view.lens = lens.dataset.lens; renderReader(); renderSentences(); return; }
  const f = e.target.closest('[data-focus]');
  if (f) focusSentence(Number(f.dataset.focus));
});

function focusSentence(i) {
  const el = $('reader').querySelector(`[data-i="${i}"]`);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add('focus');
  setTimeout(() => el.classList.remove('focus'), 2400);
  showPop(el);
}

// ---------- one sentence's answers ----------
const pop = document.createElement('div');
pop.className = 'tru-pop';
pop.hidden = true;
document.body.append(pop);
function showPop(el) {
  const s = view.data.sentences[Number(el.dataset.i)];
  pop.innerHTML = `<div class="pop-head">This sentence <button type="button" class="x" aria-label="Close">×</button></div>
    <ul class="k-list">${Object.entries(SENT_UI).map(([id, ui]) => {
      const v = s.p[qIndex(id)];
      const t = ui.flag(v) ? (id === 'true' || id === 'disputed' ? 'alert' : 'yes') : 'no';
      return `<li class="k-row"><span>${ui.label}</span><span class="k-p ${t}">${v}%</span>${bar(v, t)}</li>`;
    }).join('')}</ul>`;
  pop.hidden = false;
  const r = el.getBoundingClientRect();
  const w = Math.min(300, innerWidth - 24);
  pop.style.width = `${w}px`;
  pop.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, r.left + scrollX))}px`;
  // Below the sentence, or above it when there's no room below.
  const below = r.bottom + pop.offsetHeight + 16 < innerHeight;
  pop.style.top = `${(below ? r.bottom + 8 : r.top - pop.offsetHeight - 8) + scrollY}px`;
  pop.querySelector('.x').addEventListener('click', () => { pop.hidden = true; });
}
$('reader').addEventListener('click', e => {
  const el = e.target.closest('.s');
  if (el && !String(getSelection())) showPop(el);
});
$('reader').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('s')) showPop(e.target); });
document.addEventListener('click', e => { if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('.s, [data-focus]')) pop.hidden = true; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') pop.hidden = true; });

// ---------- the bookmarklet ----------
// It runs on the article in your own browser, where the paywall already let
// you in: it takes the biggest <article> (or <main>, or the body), copies its
// text to the clipboard, opens Tru, and posts the text to it when Tru says
// it's ready. If the site cuts Tru off from its opener, the clipboard copy
// is there to paste.
const BOOKMARKLET = `(()=>{const o=${JSON.stringify(location.origin)};const a=[...document.querySelectorAll('article')].sort((x,y)=>y.innerText.length-x.innerText.length)[0];const r=(a&&a.innerText.length>1500?a:null)||document.querySelector('main')||document.body;const h=document.querySelector('h1');const d={tru:1,url:location.href,title:(h&&h.innerText.trim())||document.title,text:r.innerText.slice(0,80000)};try{navigator.clipboard.writeText(d.text).catch(()=>{})}catch(e){}const w=window.open(o+'/jev/demos/tru/?from=bookmarklet','_blank');const f=e=>{if(e.origin===o&&e.data==='tru-ready'&&w){w.postMessage(d,o);removeEventListener('message',f)}};addEventListener('message',f)})()`;
$('bm').href = `javascript:${encodeURIComponent(BOOKMARKLET)}`;
$('bm').addEventListener('click', e => { e.preventDefault(); showError('Drag “Check with Tru” to your bookmarks bar, then click it on an article.'); });

const params = new URLSearchParams(location.search);
if (params.get('from') === 'bookmarklet') {
  setTab(true);
  let got = false;
  addEventListener('message', e => {
    if (got || e.source !== window.opener || e.data?.tru !== 1 || typeof e.data.text !== 'string') return;
    got = true;
    $('text').value = e.data.text.slice(0, 80000);
    $('paste-url').value = typeof e.data.url === 'string' ? e.data.url : '';
    view.pasteTitle = typeof e.data.title === 'string' ? e.data.title.slice(0, 300) : '';
    history.replaceState(null, '', location.pathname);
    check({ text: $('text').value, url: $('paste-url').value || undefined, title: view.pasteTitle || undefined });
  });
  if (window.opener) window.opener.postMessage('tru-ready', '*');
  setTimeout(() => { if (!got) showError('The article’s site didn’t let it send its text here. The bookmarklet copied it: paste it below (⌘V) and press Check.'); }, 2500);
} else if (params.get('url')) {
  $('url').value = params.get('url');
  check({ url: params.get('url') });
}

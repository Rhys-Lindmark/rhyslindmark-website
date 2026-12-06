// Wiki Odds: any Wikipedia article, with Jev's odds beside it.
// The article comes straight from Wikipedia's public API. The odds come from
// /api/jev/wiki, which fetches the same article itself and asks Jev. Articles
// in the Random pool carry recorded answers (pool.json), so a first visit is
// instant and costs nothing.
(() => {
  const BASE = '/jev/demos/wiki';
  const WIKI = 'https://en.wikipedia.org';
  const API = '/api/jev/wiki';
  const TURNSTILE_SITEKEY = '0x4AAAAAAFoxX_DwyD2--6xP';
  const MAX_CUSTOM = 10;
  const DROP_SECTIONS = /^(see also|references|notes|external links|further reading|citations|sources|bibliography|footnotes|works cited|notes and references|general and cited sources)$/i;

  const KIND_LABELS = {
    person: 'a person', place: 'a place', organization: 'an organization', event: 'an event',
    creative_work: 'a creative work', living_thing: 'a living thing', topic: 'a topic',
  };
  const PACK_LABELS = {
    custom: 'Your questions', general: 'About this page', person: 'If a person', place: 'If a place',
    organization: 'If an organization', event: 'If an event', creative_work: 'If a creative work',
    living_thing: 'If a living thing', topic: 'If a topic',
  };

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toPath = title => title.replace(/ /g, '_');
  const fromPath = seg => decodeURIComponent(seg).replace(/_/g, ' ');
  const band = p => p >= 0.7 ? 'likely' : p <= 0.3 ? 'unlikely' : 'unclear';
  const money = c => c < 0.001 ? `$${c.toFixed(5)}` : `$${c.toFixed(4)}`;
  const kTokens = n => n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
  function odds(p) {
    const q = Math.min(Math.max(p, 0.01), 0.99);
    const r = q >= 0.5 ? q / (1 - q) : (1 - q) / q;
    const n = r >= 10 ? Math.round(r) : Math.round(r * 10) / 10;
    return n <= 1.1 ? 'about even odds' : `about ${n} to 1 ${q >= 0.5 ? 'for' : 'against'}`;
  }

  // ---------- reader's own questions (kept in this browser) ----------
  const custom = {
    list() { try { return JSON.parse(localStorage.getItem('wikiOddsQuestions') || '[]').slice(0, MAX_CUSTOM); } catch { return []; } },
    save(l) { try { localStorage.setItem('wikiOddsQuestions', JSON.stringify(l.slice(0, MAX_CUSTOM))); } catch {} },
  };

  // ---------- human check, only when the server asks ----------
  const human = {
    token: '', widget: null, waiting: null, loaded: null,
    ok() { try { return Number(localStorage.getItem('jevHumanUntil')) > Date.now() + 60000; } catch { return false; } },
    set(until) { try { if (until) localStorage.setItem('jevHumanUntil', String(until)); } catch {} },
    load() {
      this.loaded ||= new Promise((res, rej) => {
        window.wikiOddsTurnstile = res;
        const s = document.createElement('script');
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=wikiOddsTurnstile&render=explicit';
        s.async = true; s.onerror = () => rej(new Error('The human check could not load.'));
        document.head.append(s);
      });
      return this.loaded;
    },
    // Shows the widget in `box` and resolves with a token.
    async get(box) {
      await this.load();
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

  async function callApi(payload) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
      if (r.ok) { human.set(data.human_until); return data; }
      if (data.needs_human && attempt === 0) {
        try { localStorage.removeItem('jevHumanUntil'); } catch {}
        view.needHuman = true; renderOdds();
        payload = { ...payload, verification_token: await human.get($('human-check')) };
        view.needHuman = false; renderOdds();
        continue;
      }
      throw Object.assign(new Error(data.error || `HTTP ${r.status}`), { data });
    }
  }

  // ---------- recorded answers for the Random pool ----------
  let poolPromise = null;
  const EMPTY_POOL = { kinds: [], questions: [], articles: {} };
  const pool = () => (poolPromise ||= fetch(`${BASE}/pool.json?v=wo-1`).then(r => r.ok ? r.json() : EMPTY_POOL).catch(() => EMPTY_POOL));
  // pool.json stores each article's probabilities in question order; this
  // rebuilds the same shape /api/jev/wiki returns.
  function recorded(p, title) {
    const a = p.articles[title];
    if (!a) return null;
    const kinds = p.kinds.map((k, i) => [k, a.k[i]]).sort((x, y) => y[1] - x[1]);
    const rows = p.questions.map(([id, pack, q], i) => ({ id: `${pack}.${id}`, pack, text: q.replaceAll('{t}', title), p: a.p[i] }));
    return { title, revid: a.r, chars: a.c, questions: p.questions.length + 1, kind: kinds[0][0], kinds, rows, usage: { tokens: a.t, cost: a.t * 0.042 / 1e6 }, recorded: true };
  }

  // ---------- state ----------
  const view = { title: null, odds: null, customRows: null, loading: false, customLoading: false, error: null, customError: null, showAll: false, needHuman: false, seq: 0 };

  // ---------- article ----------
  function sanitize(doc) {
    doc.querySelectorAll('script, style, link, meta, base, iframe, object, embed, form, noscript').forEach(el => el.remove());
    for (const el of doc.querySelectorAll('*')) {
      for (const a of [...el.attributes]) {
        if (/^on/i.test(a.name)) el.removeAttribute(a.name);
        if ((a.name === 'href' || a.name === 'src') && /^\s*javascript:/i.test(a.value)) el.removeAttribute(a.name);
      }
    }
  }

  function trimSections(doc) {
    for (const h of doc.querySelectorAll('h2')) {
      if (DROP_SECTIONS.test(h.textContent.trim())) h.closest('section')?.remove();
    }
    // Navigation chrome (series sidebars, navboxes, portal boxes) needs Wikipedia's
    // own scripts to stay collapsed, and isn't the article anyway.
    doc.querySelectorAll('.mw-editsection, .navbox, .navbox-styles, .vertical-navbox, .navbox-vertical, .sidebar, .side-box, .portalbox, .portal-bar, .navbar, .metadata, .ambox, .ombox, .reflist, .mw-references-wrap, .sistersitebox, .noprint, .mw-empty-elt, .shortdescription, .hatnote, .toc, .mw-jump-link').forEach(el => el.remove());
  }

  // Parsoid writes links as "./Title". Articles stay in the app; everything else goes to Wikipedia.
  function fixLinks(root) {
    for (const a of root.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      if (href.startsWith('./')) {
        const [path, hash] = href.slice(2).split('#');
        const title = fromPath(path.split('?')[0]);
        if (/^[^:]+:/.test(title) || a.classList.contains('new')) {
          a.href = `${WIKI}/wiki/${path}${hash ? '#' + hash : ''}`; a.target = '_blank'; a.rel = 'noopener';
        } else {
          a.href = `${BASE}/${toPath(title)}`; a.dataset.title = title;
        }
      } else if (href.startsWith('#')) {
        // in-page anchor (a footnote); footnotes are trimmed, so drop it
        if (a.closest('sup')) a.closest('sup').remove();
      } else {
        a.target = '_blank'; a.rel = 'noopener';
      }
    }
    for (const img of root.querySelectorAll('img')) {
      img.loading = 'lazy';
      for (const attr of ['src', 'srcset']) {
        const v = img.getAttribute(attr);
        if (v) img.setAttribute(attr, v.replace(/(^|,\s*)\/\//g, '$1https://'));
      }
    }
  }

  async function loadArticle(title) {
    const t = encodeURIComponent(toPath(title));
    const [summary, html] = await Promise.all([
      fetch(`${WIKI}/api/rest_v1/page/summary/${t}?redirect=true`).then(r => r.ok ? r.json() : null),
      fetch(`${WIKI}/api/rest_v1/page/html/${t}?redirect=true`).then(r => r.ok ? r.text() : null),
    ]);
    if (!summary || !html) return null;
    const doc = new DOMParser().parseFromString(html.replace(/<base\b[^>]*>/gi, ''), 'text/html');
    sanitize(doc); trimSections(doc); fixLinks(doc.body);
    return { title: summary.titles?.normalized || summary.title, display: summary.titles?.display || esc(summary.title), description: summary.description || '', type: summary.type, body: doc.body };
  }

  function renderArticle(a) {
    const el = $('article');
    const path = toPath(a.title);
    $('article-head').innerHTML = `
      <p class="source">From Wikipedia, the free encyclopedia · <a href="${WIKI}/wiki/${esc(encodeURIComponent(path))}" target="_blank" rel="noopener">View on Wikipedia</a></p>
      <h1>${a.display.replace(/<(?!\/?(i|b|span)\b)[^>]*>/g, '')}</h1>
      ${a.description ? `<p class="desc">${esc(a.description)}</p>` : ''}`;
    el.innerHTML = `
      <div class="mw"></div>
      <p class="license">Text from the Wikipedia article <a href="${WIKI}/wiki/${esc(encodeURIComponent(path))}" target="_blank" rel="noopener">${esc(a.title)}</a> (<a href="${WIKI}/w/index.php?title=${esc(encodeURIComponent(path))}&action=history" target="_blank" rel="noopener">authors</a>), under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>.</p>`;
    el.querySelector('.mw').append(...a.body.childNodes);
  }

  // ---------- odds panel ----------
  function rowHtml(row) {
    const pct = Math.round(row.p * 100);
    const x = row.pack === 'custom' ? `<button class="x" data-remove="${row.index}" title="Stop asking this" aria-label="Remove">×</button>` : '';
    return `<div class="row ${band(row.p)}"><div class="q">${esc(row.text)}</div><div class="p" title="${odds(row.p)}">${pct}%</div>${x}<div class="bar"><i style="width:${Math.max(pct, 1)}%"></i></div></div>`;
  }
  const section = (pack, rows) => rows.length ? `<section><h3>${PACK_LABELS[pack]}</h3>${rows.map(rowHtml).join('')}</section>` : '';

  function renderOdds() {
    const box = $('odds-card');
    const o = view.odds;
    let head = '', body = '';
    if (view.error) {
      body = `<p class="err">${esc(view.error)}</p>${view.retry ? '<button class="primary" data-act="retry">Try again</button>' : ''}`;
    } else if (!o) {
      body = `<p class="muted">Jev is reading the article…</p>${'<div class="skel"></div>'.repeat(6)}`;
    } else {
      const [top, p] = o.kinds[0];
      const second = o.kinds[1];
      const or = p < 0.6 && second ? ` <span class="muted">or ${KIND_LABELS[second[0]]} ${Math.round(second[1] * 100)}%</span>` : '';
      head = `<p class="kind">Jev reads this as <b>${KIND_LABELS[top]}</b> <span class="muted">${Math.round(p * 100)}%</span>${or}</p>`;
      const shownPacks = ['general', top];
      const customRows = view.customRows || [];
      let customBlock = '';
      if (custom.list().length) {
        customBlock = view.customError ? `<section><h3>Your questions</h3><p class="err">${esc(view.customError)}</p></section>`
          : view.customLoading && !customRows.length ? `<section><h3>Your questions</h3><div class="skel"></div></section>`
          : section('custom', customRows);
      }
      const hidden = [...new Set(o.rows.map(r => r.pack))].filter(pk => !shownPacks.includes(pk));
      const hiddenCount = o.rows.filter(r => hidden.includes(r.pack)).length;
      body = customBlock + shownPacks.map(pk => section(pk, o.rows.filter(r => r.pack === pk))).join('') +
        `<button class="more" data-act="more">${view.showAll ? 'Hide' : 'Show'} the other ${hiddenCount} answers</button>` +
        `<p class="more-note muted">Jev answered them in the same call, in case the article was another kind.</p>` +
        (view.showAll ? hidden.map(pk => section(pk, o.rows.filter(r => r.pack === pk))).join('') : '');
    }
    const n = custom.list().length;
    const meta = o ? `${o.recorded ? 'Recorded answers' : o.cached ? 'Cached answers' : '1 Jev call'} · ${o.questions} questions · ${kTokens(o.usage.tokens)} tokens · ${money(o.usage.cost)}${o.recorded || o.cached ? '' : ` · ${(o.ms / 1000).toFixed(1)} s`}` : '';
    box.innerHTML = `
      <div class="card">
        <div class="card-head"><div class="brand-sm"><span class="dot"></span>Jev’s odds</div><button class="share" data-act="share" title="Copy a link to this page">Share</button></div>
        ${head}
        <div class="rows">${body}</div>
        ${view.needHuman ? '<p class="muted small">One quick check that you’re a person, then Jev answers.</p>' : ''}
        <form class="ask">
          <input name="q" maxlength="200" autocomplete="off" placeholder="${n >= MAX_CUSTOM ? `You have ${MAX_CUSTOM} questions` : 'Ask your own yes/no question'}" ${view.customLoading || n >= MAX_CUSTOM ? 'disabled' : ''}>
          <button ${view.customLoading || n >= MAX_CUSTOM ? 'disabled' : ''}>${view.customLoading ? 'Asking…' : 'Ask'}</button>
        </form>
        <p class="hint muted">Jev asks your questions on every article you open${n ? ` (${n} of ${MAX_CUSTOM})` : ''}. Try “Would this make a good movie?”</p>
        <p class="meta muted">${meta}</p>
      </div>`;
    wireOdds();
  }

  function wireOdds() {
    const box = $('odds-card');
    box.querySelectorAll('[data-act]').forEach(el => el.addEventListener('click', async e => {
      e.preventDefault();
      const act = el.dataset.act;
      if (act === 'more') { view.showAll = !view.showAll; renderOdds(); }
      if (act === 'retry') go(view.title, { replace: true });
      if (act === 'share') {
        const url = location.href;
        try {
          if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: `${view.title}, with odds`, url });
          else { await navigator.clipboard.writeText(url); el.textContent = 'Copied'; setTimeout(() => { el.textContent = 'Share'; }, 1500); }
        } catch {}
      }
    }));
    box.querySelectorAll('[data-remove]').forEach(el => el.addEventListener('click', () => {
      const l = custom.list(); l.splice(Number(el.dataset.remove), 1); custom.save(l);
      if (view.customRows) view.customRows = l.length ? null : [];
      askCustom();
    }));
    const form = box.querySelector('form.ask');
    form.addEventListener('submit', e => {
      e.preventDefault();
      const q = form.q.value.trim();
      if (!q) return;
      const l = custom.list();
      if (!l.includes(q) && l.length < MAX_CUSTOM) l.push(q);
      custom.save(l);
      askCustom();
    });
  }

  async function askOdds(title, seq) {
    const rec = recorded(await pool(), title);
    if (rec) { view.odds = rec; return; }
    view.odds = await callApi({ title });
  }

  async function askCustom() {
    const list = custom.list();
    const seq = view.seq;
    if (!list.length || !view.title) { view.customRows = []; renderOdds(); return; }
    view.customLoading = true; view.customError = null; renderOdds();
    try {
      const data = await callApi({ title: view.title, questions: list });
      if (seq !== view.seq) return;
      view.customRows = data.rows;
    } catch (e) {
      if (seq !== view.seq) return;
      view.customError = e.message;
    }
    view.customLoading = false; renderOdds();
  }

  // ---------- navigation ----------
  async function go(title, { replace = false, push = true } = {}) {
    const seq = ++view.seq;
    Object.assign(view, { title, odds: null, customRows: null, error: null, customError: null, showAll: false, retry: false });
    $('article-head').innerHTML = `<p class="loading">Loading ${esc(title)}…</p>`;
    $('article').innerHTML = '';
    renderOdds();
    window.scrollTo(0, 0);
    let a;
    try { a = await loadArticle(title); } catch { a = null; }
    if (seq !== view.seq) return;
    if (!a) {
      $('article-head').innerHTML = `<p class="err">Wikipedia has no article called “${esc(title)}”.</p>`;
      view.error = 'No article, so no odds.'; renderOdds(); return;
    }
    view.title = a.title;
    const url = `${BASE}/${toPath(a.title).split('/').map(encodeURIComponent).join('/')}`;
    if (push) history[replace ? 'replaceState' : 'pushState']({ title: a.title }, '', url);
    document.title = `${a.title} · Wiki Odds`;
    renderArticle(a);
    try {
      await askOdds(a.title, seq);
      if (seq !== view.seq) return;
    } catch (e) {
      if (seq !== view.seq) return;
      view.error = e.data?.too_short ? 'This article is too short for Jev to judge. Try another.' : e.message;
      view.retry = !e.data?.too_short && !e.data?.not_article;
    }
    renderOdds();
    if (!view.error) askCustom();
  }

  async function randomTitle() {
    const p = await pool();
    const titles = Object.keys(p.articles).filter(t => t !== view.title);
    if (titles.length) return titles[Math.floor(Math.random() * titles.length)];
    const r = await fetch(`${WIKI}/api/rest_v1/page/random/summary`).then(r => r.json());
    return r.titles?.normalized || r.title;
  }

  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-title], a[data-home]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (a.dataset.home !== undefined) randomTitle().then(t => go(t));
    else go(a.dataset.title);
  });
  $('random').addEventListener('click', async () => go(await randomTitle()));
  window.addEventListener('popstate', e => { const t = e.state?.title || titleFromUrl(); if (t) go(t, { push: false }); });

  // Search: Wikipedia's own suggestions.
  let suggestTimer;
  $('search').addEventListener('input', e => {
    clearTimeout(suggestTimer);
    const q = e.target.value.trim();
    if (q.length < 2) return;
    suggestTimer = setTimeout(async () => {
      const r = await fetch(`${WIKI}/w/api.php?action=opensearch&format=json&origin=*&limit=8&namespace=0&search=${encodeURIComponent(q)}`).then(r => r.json()).catch(() => null);
      if (r) $('suggest').innerHTML = r[1].map(t => `<option value="${esc(t)}">`).join('');
    }, 150);
  });
  document.querySelector('form.search').addEventListener('submit', e => {
    e.preventDefault();
    const q = $('search').value.trim();
    if (q) { $('search').value = ''; $('search').blur(); go(q); }
  });

  function titleFromUrl() {
    const rest = location.pathname.slice(BASE.length).replace(/^\/+/, '');
    if (rest) return fromPath(rest);
    const q = new URLSearchParams(location.search).get('page');
    return q ? fromPath(q) : null;
  }

  const first = titleFromUrl();
  if (first) go(first, { replace: true });
  else randomTitle().then(t => go(t, { replace: true }));
})();

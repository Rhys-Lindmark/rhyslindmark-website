// Wiki Odds: any Wikipedia article, with Jev's odds beside it.
// The article comes straight from Wikipedia's public API. The odds come from
// /api/jev/wiki, which fetches the same article itself and asks Jev. Articles
// in the Random pool carry recorded answers (pool.json), so a first visit is
// instant and costs nothing.
import { cleanExtract, splitArticle, normalize, hash } from './split.js?v=wo-7';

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

  // Short labels for the graded questions' five levels (the full wording Jev
  // read is in functions/_lib/wiki-odds.js).
  const SCORE_UI = {
    'importance.reach': ['Reach', ['A few people', 'A community', 'A country', 'Many countries', 'Most of humanity']],
    'importance.lasting': ['Has mattered for', ['A few years', 'A generation', 'A century', 'Centuries', 'All of history']],
    'importance.without': ['World without it', ['No different', 'A niche changes', 'A country changes', 'Many change', 'Unrecognizable']],
    'importance.known': ['Known by', ['Specialists', 'Enthusiasts', 'Its country', 'The educated world', 'Nearly everyone']],
    'importance.builds_on': ['Builds on it', ['Nothing', 'A few topics', 'A subfield', 'A major field', 'Many fields']],
    'facet.divisive': ['Divisive', ['Not at all', 'Mildly', 'Real debate', 'Heated', 'Bitterly']],
    'facet.difficulty': ['Hard to grasp', ['Not at all', 'Easy', 'Some background', 'University level', 'Even for experts']],
  };
  const PARTS = ['importance.reach', 'importance.lasting', 'importance.without', 'importance.known', 'importance.builds_on'];
  // Each Choice with the yes/no question that says whether any option fits.
  const FACETS = [
    ['facet.era', 'facet.era_specific', 'Era', 'Not tied to one era', {
      prehistory: 'Prehistory', ancient: 'Ancient world', medieval: 'Middle Ages', early_modern: '1500–1800',
      nineteenth_century: '1800s', twentieth_century: '1900s', twenty_first_century: 'Since 2000' }],
    ['facet.region', 'facet.region_specific', 'Region', 'Global, or not tied to a place', {
      europe: 'Europe', north_america: 'US and Canada', latin_america: 'Latin America', middle_east: 'Middle East and North Africa',
      sub_saharan_africa: 'Africa south of the Sahara', russia_central_asia: 'Russia and Central Asia', south_asia: 'South Asia',
      east_asia: 'East Asia', southeast_asia: 'Southeast Asia', oceania: 'Oceania' }],
  ];
  const TIER_TEXT = {
    'top 100': 'Ranks with Wikipedia’s top 100 articles', 'top 1,000': 'Ranks with Wikipedia’s top 1,000 articles',
    'top 10,000': 'Ranks with Wikipedia’s top 10,000 articles', 'top 50,000': 'Ranks with Wikipedia’s top 50,000 articles',
    'beyond the top 50,000': 'Below Wikipedia’s top 50,000 articles',
  };
  // A Score's expected level, and the importance model, as in wiki-odds.js.
  const expected = probs => probs.reduce((sum, p, i) => sum + p * i, 0);
  function importance(scores, model) {
    if (!model) return null;
    const x = model.parts.reduce((sum, id, i) => sum + model.weights[i] * expected(scores[id]), model.intercept);
    const tier = model.tiers.find(t => x >= t.from) || model.tiers[model.tiers.length - 1];
    return { value: Math.max(0, Math.min(100, Math.round(100 * (x - model.min) / (model.max - model.min)))), tier: tier.label, raw: x };
  }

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
  const pool = () => (poolPromise ||= fetch(`${BASE}/pool.json?v=wo-3`).then(r => r.ok ? r.json() : EMPTY_POOL).catch(() => EMPTY_POOL));
  // pool.json stores each article's probabilities in question order; this
  // rebuilds the same shape /api/jev/wiki returns.
  function recorded(p, title) {
    const a = p.articles[title];
    if (!a) return null;
    const kinds = p.kinds.map((k, i) => [k, a.k[i]]).sort((x, y) => y[1] - x[1]);
    const rows = p.questions.map(([id, pack, q], i) => ({ id: `${pack}.${id}`, pack, text: q.replaceAll('{t}', title), p: a.p[i] }));
    const scores = Object.fromEntries((p.scores || []).map(([id], i) => [id, a.s[i]]));
    const choices = Object.fromEntries((p.choices || []).map(([id, , options], i) => [id, options.map((k, j) => [k, a.ch[i][j]]).sort((x, y) => y[1] - x[1])]));
    const companions = Object.fromEntries((p.companions || []).map(([id], i) => [id, a.cp[i]]));
    const questions = 1 + p.questions.length + (p.scores || []).length + (p.choices || []).length + (p.companions || []).length;
    return { title, revid: a.r, chars: a.c, questions, kind: kinds[0][0], kinds, rows, scores, choices, companions, importance: importance(scores, p.importance), usage: { tokens: a.t, cost: a.t * 0.042 / 1e6 }, recorded: true };
  }

  // ---------- every sentence ----------
  // The page splits Wikipedia's plain text itself, with the same code as the
  // API (split.js), and lines Jev's answers up with its sentences by hash. A
  // sentence edited since the answers were recorded simply has none.
  //
  // "Cited" comes from Wikipedia's own footnotes, not from Jev: a sentence is
  // cited if a footnote sits inside it or after it in the same paragraph (a
  // footnote at the end of a paragraph covers the sentences before it). Jev
  // comes in when a reader follows a footnote: /api/jev/wiki fetches the cited
  // page and asks whether it supports the sentence. (Jev's "true" judgment
  // from memory is still recorded, but it can't check recent facts, so the
  // page doesn't show it.)
  const SENT_UI = {
    cited: { label: 'Cited', flag: v => v === 0, count: n => `${n} with no citation`, top: 'No citation', low: true, color: 'false' },
    disputed: { label: 'Disputed', flag: p => p >= 70, count: n => `${n} disputed`, top: 'Most disputed', color: 'disputed' },
    evidence: { label: 'Gives evidence', flag: p => p >= 70, count: n => `${n} with numbers or sources`, top: 'Most specific', color: 'evidence' },
    opinion: { label: 'Opinion', flag: p => p >= 70, count: n => `${n} opinions`, top: 'Most opinionated', color: 'opinion' },
  };
  // Jev's questions this page shows, in order. Answers are looked up by name, so
  // recorded files with extra questions ("true", the dropped "worth telling") still work.
  const SENT_IDS = ['disputed', 'evidence', 'opinion'];
  const ROW_IDS = ['cited', ...SENT_IDS];
  // One sentence's value for a row, 0–100, or null if there is none.
  const sentVal = (s, id) => id === 'cited' ? (s.cites ? (s.cites.length ? 100 : 0) : null) : s.p ? s.p[SENT_IDS.indexOf(id)] : null;
  let sentIndexPromise = null;
  const sentIndex = () => (sentIndexPromise ||= fetch(`${BASE}/sentences/index.json?v=wo-7`).then(r => r.ok ? r.json() : []).catch(() => []).then(l => new Set(l)));

  async function fetchExtract(title) {
    const u = `${WIKI}/w/api.php?action=query&prop=extracts&explaintext=1&exsectionformat=wiki&redirects=1&format=json&formatversion=2&origin=*&titles=${encodeURIComponent(title)}`;
    const p = (await (await fetch(u)).json())?.query?.pages?.[0];
    if (!p || typeof p.extract !== 'string') throw new Error('Wikipedia’s text for this article could not be loaded.');
    return cleanExtract(p.extract);
  }

  async function readSentences(title) {
    const [text, recordedSet] = await Promise.all([fetchExtract(title), sentIndex()]);
    const split = splitArticle(text);
    let data = null;
    if (recordedSet.has(title)) {
      const r = await fetch(`${BASE}/sentences/${hash(title)}.json?v=wo-7`).catch(() => null);
      if (r?.ok && /json/.test(r.headers.get('Content-Type') || '')) data = { ...(await r.json()), recorded: true };
    }
    data ||= await callApi({ title, mode: 'sentences' });
    const byHash = new Map();
    data.h.forEach((h, i) => { if (!byHash.has(h)) byHash.set(h, data.p[i]); });
    // Only full sentences have answers; columns are re-ordered to SENT_IDS.
    const cols = SENT_IDS.map(id => data.questions.indexOf(id));
    if (cols.some(c => c < 0)) throw new Error('These answers are from an older version of Wiki Odds.');
    const sentences = split.sentences.filter(s => s.full).map(s => { const p = byHash.get(s.h); return { ...s, p: p ? cols.map(c => p[c]) : null }; });
    return { ...data, asked: data.questions.length, questions: SENT_IDS, sections: split.sections, sentences, answered: sentences.filter(s => s.p).length, truncated: split.truncated };
  }

  // Character-level map of the rendered article's prose, so a sentence's text
  // can become a Range. Footnote markers, tables and captions are skipped:
  // Wikipedia's plain text leaves them out too.
  function indexArticle(root) {
    const nodes = [], offs = [];
    let text = '', space = true;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: n => n.parentElement.closest('sup, .mw-ref, .reference, style, script, table, figure, figcaption, .hatnote, .navbox, .gallery') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    for (let n; (n = walker.nextNode());) {
      const d = n.data;
      for (let i = 0; i < d.length; i++) {
        const ws = /\s/.test(d[i]);
        if (ws && space) continue;
        text += ws ? ' ' : d[i]; nodes.push(n); offs.push(i); space = ws;
      }
    }
    return { text, nodes, offs };
  }

  function sentenceRanges(sentences) {
    const root = document.querySelector('#article .mw');
    if (!root) return [];
    const { text, nodes, offs } = indexArticle(root);
    let cursor = 0;
    return sentences.map(s => {
      const needle = normalize(s.text);
      let at = text.indexOf(needle, cursor), len = needle.length;
      if (at < 0) { at = text.indexOf(needle.slice(0, 60), cursor); len = Math.min(needle.length, text.length - at); }
      if (at < 0) return null;
      cursor = at + len;
      const r = document.createRange();
      try { r.setStart(nodes[at], offs[at]); r.setEnd(nodes[at + len - 1], offs[at + len - 1] + 1); } catch { return null; }
      return r;
    });
  }

  // Each sentence's footnotes in the rendered article (hidden sups that
  // Parsoid marks mw-ref): those inside it, else the first group after it in
  // the same paragraph or list item. Same rule as the server's citesFor.
  const noteId = sup => sup.dataset.note || null;
  function addCites(sd) {
    view.ranges ||= sentenceRanges(sd.sentences);
    sd.sentences.forEach((s, i) => {
      const r = view.ranges[i];
      if (!r) { s.cites = null; return; }
      const block = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest('p, li, dd, blockquote');
      if (!block) { s.cites = null; return; }
      const sups = [...block.querySelectorAll('sup[data-note]')].filter(x => noteId(x) && !x.closest('table, figure'));
      let ids = sups.filter(x => r.comparePoint(x, 0) === 0).map(noteId);
      if (!ids.length) {
        const after = sups.filter(x => r.comparePoint(x, 0) === 1);
        if (after.length) {
          ids = [noteId(after[0])];
          // The group: footnotes with nothing but space between them.
          for (let k = 1; k < after.length; k++) {
            const gap = document.createRange(); gap.setStartAfter(after[k - 1]); gap.setEndBefore(after[k]);
            if (String(gap).trim()) break;
            ids.push(noteId(after[k]));
          }
        }
      }
      s.cites = [...new Set(ids)];
    });
  }

  const canHighlight = typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight === 'function';
  function paintHighlights() {
    if (!canHighlight) return;
    for (const c of Object.values(SENT_UI)) CSS.highlights.delete(`jev-${c.color}`);
    const sd = view.sent;
    if (!sd?.sentences || !view.highlight) return;
    const id = view.highlight, ui = SENT_UI[id];
    view.ranges ||= sentenceRanges(sd.sentences);
    const marked = sd.sentences.map((s, i) => { const v = sentVal(s, id); return v != null && ui.flag(v) ? view.ranges[i] : null; }).filter(Boolean);
    CSS.highlights.set(`jev-${ui.color}`, new Highlight(...marked));
  }

  function focusSentence(i) {
    const sd = view.sent;
    view.ranges ||= sentenceRanges(sd.sentences);
    const r = view.ranges[i];
    if (!r) return;
    const rect = r.getBoundingClientRect();
    window.scrollTo({ top: window.scrollY + rect.top - 140, behavior: 'smooth' });
    if (canHighlight) {
      CSS.highlights.set('jev-focus', new Highlight(r));
      clearTimeout(focusSentence.t); focusSentence.t = setTimeout(() => CSS.highlights.delete('jev-focus'), 2600);
    }
    showSentencePop(i, rect);
  }

  // Click a sentence in the article: its answers.
  function showSentencePop(i, rect) {
    const sd = view.sent, s = sd.sentences[i];
    let pop = $('sent-pop');
    if (!pop) { pop = document.createElement('div'); pop.id = 'sent-pop'; pop.className = 'sent-pop'; document.body.append(pop); }
    if (!s.p && !s.cites) { pop.hidden = true; return; }
    const rows = s.p ? SENT_IDS.map(id => {
      const v = sentVal(s, id);
      return `<div class="row ${band(v / 100)}"><div class="q">${SENT_UI[id].label}</div><div class="p">${v}%</div><div class="bar"><i style="width:${Math.max(v, 1)}%"></i></div></div>`;
    }).join('') : '';
    pop.innerHTML = `<div class="sp-head">This sentence <button class="x" aria-label="Close">×</button></div>${rows}<div class="sp-src">${sourcesHtml(s)}</div>`;
    pop.dataset.i = i;
    pop.hidden = false;
    const w = Math.min(320, window.innerWidth - 24);
    pop.style.width = `${w}px`;
    pop.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - w - 12))}px`;
    pop.style.top = `${rect.bottom + 8 + window.scrollY}px`;
    pop.querySelector('.x').onclick = () => { pop.hidden = true; };
    wireSources(pop, s);
  }

  // ---------- follow the source ----------
  const VERDICT = {
    supports: ['Supports it', 'good'],
    contradicts: ['Contradicts it', 'bad'],
    says_nothing: ['The page doesn’t say it', 'mid'],
  };
  const domainOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  function sourcesHtml(s) {
    if (!s.cites) return '';
    if (!s.cites.length) return `<p class="sp-none">No citation: Wikipedia gives no footnote for this sentence.</p>`;
    const notes = s.cites.map(id => view.refs?.[id]).filter(Boolean);
    const checked = view.sourceChecks.get(s.h);
    const list = notes.map(r => r.url
      ? `<a class="sp-ref" href="${esc(r.url)}" target="_blank" rel="noopener" title="${esc(r.label)}">[${r.n}] ${esc(domainOf(r.url))}</a>`
      : `<span class="sp-ref" title="${esc(r.label)}">[${r.n}] ${esc(r.label.slice(0, 40))}${r.label.length > 40 ? '…' : ''}</span>`).join(' ');
    let out = `<div class="sp-refs"><span class="sp-k">Cited</span> ${list}</div>`;
    if (!checked) {
      if (notes.some(r => r.url)) out += `<button class="sp-follow" data-follow>Follow the source</button>`;
    } else if (checked.loading) {
      out += `<p class="sp-wait muted">Reading the cited page… A long PDF can take half a minute.</p>`;
    } else if (checked.error) {
      out += `<p class="err small">${esc(checked.error)}</p><button class="sp-follow" data-follow>Try again</button>`;
    } else {
      out += checked.sources.map(src => {
        const v = VERDICT[src.verdict];
        const head = src.status === 'checked'
          ? `<b class="vd ${v[1]}">${v[0]}</b> <span class="muted">${src.p}%</span>`
          : `<b class="vd na">${src.status === 'no_link' ? 'No link to read' : 'Couldn’t read'}</b>${src.reason ? ` <span class="muted">${esc(src.reason)}</span>` : ''}`;
        const where = src.url ? `<a href="${esc(src.url)}" target="_blank" rel="noopener">[${src.n}] ${esc(src.domain || domainOf(src.url))}</a>${src.archived ? ' <span class="muted">(archived copy)</span>' : ''}${src.document ? ` <span class="muted">and the <a href="${esc(src.document)}" target="_blank" rel="noopener">PDF it links to</a></span>` : src.pdf ? ' <span class="muted">(PDF)</span>' : ''}` : `[${src.n}]`;
        const quote = src.excerpt ? `<q class="sp-q">${esc(src.excerpt)}</q>` : '';
        return `<div class="sp-v"><div>${where}</div><div>${head}</div>${quote}</div>`;
      }).join('') + (checked.more ? `<p class="muted small">${checked.more} more footnote${checked.more > 1 ? 's' : ''} not checked.</p>` : '');
    }
    return out;
  }
  function wireSources(pop, s) {
    const btn = pop.querySelector('[data-follow]');
    if (btn) btn.onclick = () => followSource(s);
  }
  async function followSource(s) {
    const seq = view.seq;
    const redraw = () => {
      const pop = $('sent-pop');
      if (!pop || pop.hidden || view.sent?.sentences?.[Number(pop.dataset.i)] !== s) return;
      pop.querySelector('.sp-src').innerHTML = sourcesHtml(s); wireSources(pop, s);
    };
    view.sourceChecks.set(s.h, { loading: true }); redraw();
    try {
      const data = await callApi({ title: view.title, mode: 'source', sentence: s.text });
      if (seq !== view.seq) return;
      view.sourceChecks.set(s.h, data);
    } catch (e) {
      if (seq !== view.seq) return;
      view.sourceChecks.set(s.h, { error: e.message });
    }
    redraw();
  }

  function sentenceAt(x, y) {
    const sd = view.sent;
    if (!sd?.sentences) return -1;
    let node, offset;
    if (document.caretPositionFromPoint) { const c = document.caretPositionFromPoint(x, y); node = c?.offsetNode; offset = c?.offset; }
    else if (document.caretRangeFromPoint) { const c = document.caretRangeFromPoint(x, y); node = c?.startContainer; offset = c?.startOffset; }
    if (!node) return -1;
    view.ranges ||= sentenceRanges(sd.sentences);
    return view.ranges.findIndex(r => { try { return r && r.comparePoint(node, offset) === 0; } catch { return false; } });
  }

  function sentencesHtml() {
    const sd = view.sent;
    if (!sd) return '';
    if (sd.loading) return `<section class="sent"><h3>Every sentence</h3><p class="muted small">Jev is reading every sentence…</p><div class="skel"></div><div class="skel"></div></section>`;
    if (sd.error) return `<section class="sent"><h3>Every sentence</h3><p class="err small">${esc(sd.error)}</p></section>`;
    const answered = sd.sentences.filter(s => s.p);
    const n = answered.length;
    if (!n) return '';
    const all = n < sd.sentences.length ? `${n} of ${sd.sentences.length}` : sd.truncated ? `First ${n}` : `${n}`;
    const rows = ROW_IDS.map(id => {
      const ui = SENT_UI[id];
      const vals = sd.sentences.map(s => sentVal(s, id)).filter(v => v != null);
      if (!vals.length) return '';
      const mean = Math.round(vals.reduce((a, v) => a + v, 0) / vals.length);
      const flagged = vals.filter(ui.flag).length;
      const open = view.sentOpen === id;
      return `<div class="srow${open ? ' open' : ''}" data-sent="${id}">
        <div class="sr-top"><span class="sr-l">${ui.label}</span><span class="sr-v">${mean}%</span></div>
        <div class="bar sbar ${ui.color}"><i style="width:${Math.max(mean, 1)}%"></i></div>
        <div class="sr-n muted">${ui.count(flagged)} <span class="chev">${open ? '▴' : '▾'}</span></div>
      </div>${open ? sentDetailHtml(id) : ''}`;
    }).join('');
    return `<section class="sent"><h3>Every sentence</h3>
      <p class="sent-lede muted">${all} sentences read</p>
      ${rows}</section>`;
  }

  function sentDetailHtml(id) {
    const sd = view.sent, ui = SENT_UI[id];
    const scored = sd.sentences.map((s, i) => [s, i, sentVal(s, id)]).filter(x => x[2] != null);
    scored.sort((a, b) => ui.low ? a[2] - b[2] : b[2] - a[2]);
    const shown = id === 'cited' ? scored.filter(x => ui.flag(x[2])) : scored;
    const item = ([s, i, v]) => `<li><button class="sent-link" data-focus="${i}">${id === 'cited' ? '' : `<span class="pct">${v}%</span> `}${esc(s.text.length > 220 ? s.text.slice(0, 217) + '…' : s.text)}</button></li>`;
    // Sections with at least three sentences, by their average.
    const bySec = new Map();
    for (const [s, , v] of scored) { const l = bySec.get(s.section) || []; l.push(v); bySec.set(s.section, l); }
    const secs = [...bySec].filter(([, v]) => v.length >= 3).map(([k, v]) => [sd.sections[k], Math.round(v.reduce((a, b) => a + b, 0) / v.length), v.length]);
    secs.sort((a, b) => ui.low ? a[1] - b[1] : b[1] - a[1]);
    const hl = canHighlight ? `<button class="hl-btn ${ui.color}${view.highlight === id ? ' on' : ''}" data-hl="${id}">${view.highlight === id ? 'Hide highlights' : 'Highlight them in the article'}</button>` : '';
    return `<div class="sdetail">${hl}
      ${shown.length ? `<h4>${ui.top}</h4><ol>${shown.slice(0, 5).map(item).join('')}</ol>` : ''}
      ${secs.length > 1 ? `<h4>By section</h4>${secs.slice(0, 5).map(([h, v, c]) => `<div class="secrow"><span>${esc(h)}</span><span class="muted">${c} sentences</span><b>${v}%${id === 'cited' ? ' cited' : ''}</b></div>`).join('')}` : ''}
    </div>`;
  }

  async function askSentences(title, seq) {
    view.sent = { loading: true }; renderOdds();
    try {
      const sd = await readSentences(title);
      if (seq !== view.seq) return;
      view.sent = sd;
      addCites(sd);
    } catch (e) {
      if (seq !== view.seq) return;
      view.sent = { error: e.data?.too_short ? 'Too few sentences to read.' : e.message };
    }
    renderOdds();
  }

  // ---------- state ----------
  const view = { sent: null, sentOpen: null, highlight: null, ranges: null, refs: null, sourceChecks: new Map(), title: null, odds: null, customRows: null, loading: false, customLoading: false, error: null, customError: null, showAll: false, needHuman: false, seq: 0 };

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

  // The reference list, read before it is trimmed: footnote id -> its number,
  // a label and its first link (the original, else an archived copy).
  const ARCHIVE = /^https?:\/\/(web\.archive\.org|archive\.(today|is|ph|org)|webcitation\.org)\//i;
  function readRefs(doc) {
    const refs = {};
    for (const li of doc.querySelectorAll('ol.mw-references > li[id^="cite_note-"]')) {
      const text = li.querySelector('.mw-reference-text');
      const links = [...li.querySelectorAll('a[rel~="mw:ExtLink"]')].map(a => a.getAttribute('href').replace(/^\/\//, 'https://')).filter(u => /^https?:\/\//.test(u));
      refs[li.id] = { n: Number(li.dataset.mwFootnoteNumber) || null, label: normalize((text || li).textContent), url: links.find(u => !ARCHIVE.test(u)) || links[0] || null };
    }
    return refs;
  }

  // Parsoid writes links as "./Title". Articles stay in the app; everything else goes to Wikipedia.
  function fixLinks(root) {
    for (const a of root.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      // A footnote marker: keep it (hidden) with the note it points to.
      const note = href.match(/#(cite_note-[^#]+)$/)?.[1];
      if (note && a.closest('sup')) { a.closest('sup').dataset.note = note; a.removeAttribute('href'); continue; }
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
    sanitize(doc); const refs = readRefs(doc); trimSections(doc); fixLinks(doc.body);
    return { title: summary.titles?.normalized || summary.title, display: summary.titles?.display || esc(summary.title), description: summary.description || '', type: summary.type, body: doc.body, refs };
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
  // A five-level Score as a meter filled to its expected level, labelled with
  // the nearest level. The tooltip has the whole distribution.
  function meterHtml(id, probs) {
    const [label, levels] = SCORE_UI[id];
    const e = expected(probs);
    const dist = probs.map((p, i) => `${levels[i]}: ${Math.round(p * 100)}%`).join('\n');
    return `<div class="meter-row" title="${esc(dist)}"><span class="ml">${label}</span><span class="meter"><i style="width:${Math.max(2, e / 4 * 100)}%"></i></span><span class="mv">${levels[Math.round(e)]}</span></div>`;
  }
  // Choice + companion: above 0.7 the top option stands, below 0.3 "none fits"
  // is the answer, and in between the top option is shown as loose.
  function facetHtml([cid, nid, label, none, names], o) {
    const top = o.choices[cid], tied = o.companions[nid];
    let v;
    if (tied <= 0.3) v = `<span class="muted">${none}</span>`;
    else {
      const [k, p] = top[0];
      const alt = p < 0.5 && top[1] ? ` <span class="muted">or ${names[top[1][0]]} ${Math.round(top[1][1] * 100)}%</span>` : '';
      v = `<b>${names[k]}</b> <span class="muted">${Math.round(p * 100)}%</span>${alt}${tied < 0.7 ? ' <span class="muted">· loosely</span>' : ''}`;
    }
    return `<div class="facet" title="Tied to one ${label.toLowerCase() === 'era' ? 'period' : 'place'}: ${Math.round(tied * 100)}%"><span class="ml">${label}</span><span>${v}</span></div>`;
  }
  function profileHtml(o) {
    if (!o.scores || !o.scores['importance.reach']) return '';
    return `<section><h3>Why it matters this much</h3>${PARTS.map(id => meterHtml(id, o.scores[id])).join('')}</section>` +
      `<section><h3>When, where, how hard</h3>${FACETS.map(f => facetHtml(f, o)).join('')}${meterHtml('facet.divisive', o.scores['facet.divisive'])}${meterHtml('facet.difficulty', o.scores['facet.difficulty'])}</section>`;
  }
  function importanceHtml(o) {
    const imp = o.importance;
    if (!imp) return '';
    const why = `${TIER_TEXT[imp.tier] || imp.tier}. The average of Jev’s five judgments under “Why it matters this much”, on tiers fitted to Wikipedia editors’ own ranking (Vital articles).`;
    return `<p class="imp" title="${esc(why)}">Importance <b>${imp.value}</b><span class="muted">/100</span></p>`;
  }
  const section = (pack, rows) => rows.length ? `<section><h3>${PACK_LABELS[pack]}</h3>${rows.map(rowHtml).join('')}</section>` : '';

  function renderOdds() {
    const box = $('odds-card');
    const o = view.odds;
    let head = '', body = '';
    if (view.error) {
      body = `<p class="err">${esc(view.error)}</p>${view.retry ? '<button class="primary" data-act="retry">Try again</button>' : ''}`;
    } else if (!o) {
      body = sentencesHtml() + `<p class="muted">Jev is reading the article…</p>${'<div class="skel"></div>'.repeat(4)}`;
    } else {
      const [top, p] = o.kinds[0];
      const second = o.kinds[1];
      const or = p < 0.6 && second ? ` <span class="muted">or ${KIND_LABELS[second[0]]} ${Math.round(second[1] * 100)}%</span>` : '';
      head = `${importanceHtml(o)}<p class="kind">Jev reads this as <b>${KIND_LABELS[top]}</b> <span class="muted">${Math.round(p * 100)}%</span>${or}</p>`;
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
      body = sentencesHtml() + profileHtml(o) + customBlock + shownPacks.map(pk => section(pk, o.rows.filter(r => r.pack === pk))).join('') +
        `<button class="more" data-act="more">${view.showAll ? 'Hide' : 'Show'} the other ${hiddenCount} answers</button>` +
        `<p class="more-note muted">Jev answered them in the same call, in case the article was another kind.</p>` +
        (view.showAll ? hidden.map(pk => section(pk, o.rows.filter(r => r.pack === pk))).join('') : '');
    }
    const n = custom.list().length;
    const sd = view.sent?.usage ? view.sent : null;
    const sentMeta = sd ? `<br>Every sentence: ${sd.recorded ? 'recorded answers' : sd.cached ? 'cached answers' : `${sd.calls} Jev calls in parallel`} · ${sd.answered * sd.asked} questions · ${kTokens(sd.usage.tokens)} tokens · ${money(sd.usage.cost)}${sd.recorded || sd.cached ? '' : ` · ${(sd.ms / 1000).toFixed(1)} s`}` : '';
    const meta = o ? `${o.recorded ? 'Recorded answers' : o.cached ? 'Cached answers' : '1 Jev call'} · ${o.questions} questions · ${kTokens(o.usage.tokens)} tokens · ${money(o.usage.cost)}${o.recorded || o.cached ? '' : ` · ${(o.ms / 1000).toFixed(1)} s`}${sentMeta}` : '';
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
    box.querySelectorAll('[data-sent]').forEach(el => el.addEventListener('click', () => {
      view.sentOpen = view.sentOpen === el.dataset.sent ? null : el.dataset.sent; renderOdds();
    }));
    box.querySelectorAll('[data-hl]').forEach(el => el.addEventListener('click', () => {
      view.highlight = view.highlight === el.dataset.hl ? null : el.dataset.hl; paintHighlights(); renderOdds();
    }));
    box.querySelectorAll('[data-focus]').forEach(el => el.addEventListener('click', () => focusSentence(Number(el.dataset.focus))));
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
    Object.assign(view, { title, odds: null, customRows: null, error: null, customError: null, showAll: false, retry: false, sent: null, sentOpen: null, highlight: null, ranges: null, refs: null, sourceChecks: new Map() });
    paintHighlights();
    if ($('sent-pop')) $('sent-pop').hidden = true;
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
    view.refs = a.refs;
    askSentences(a.title, seq);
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
    const withSentences = await sentIndex();
    let titles = Object.keys(p.articles).filter(t => t !== view.title);
    // Prefer articles whose every-sentence reading is recorded too (free).
    if (withSentences.size >= 50) { const both = titles.filter(t => withSentences.has(t)); if (both.length) titles = both; }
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
  $('article').addEventListener('click', e => {
    if (e.target.closest('a, button') || !view.sent?.sentences || String(getSelection()).length) return;
    const i = sentenceAt(e.clientX, e.clientY);
    const pop = $('sent-pop');
    if (i < 0) { if (pop) pop.hidden = true; return; }
    const r = view.ranges[i];
    const rects = [...r.getClientRects()];
    const hit = rects.find(x => e.clientY >= x.top && e.clientY <= x.bottom) || r.getBoundingClientRect();
    if (canHighlight) { CSS.highlights.set('jev-focus', new Highlight(r)); clearTimeout(focusSentence.t); focusSentence.t = setTimeout(() => CSS.highlights.delete('jev-focus'), 2600); }
    showSentencePop(i, hit);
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

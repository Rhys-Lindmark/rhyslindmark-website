// Tru (/jev/demos/tru): Wiki Odds' every-sentence reading for any web page.
// A paper, a news story, a blog post: the server fetches the page, pulls out
// its readable text, and Jev answers Wiki Odds' four questions (true?
// disputed? gives evidence? opinion?) about every full sentence, plus a few
// about the page as a whole. Pages a server can't fetch (paywalls, or sites
// like the NYT that answer servers with 403) can be pasted instead.
//
// The sentence questions, the splitting and the request packing are Wiki
// Odds' own (functions/_lib/wiki-odds.js, public/jev/demos/wiki/split.js), so
// both demos ask the same thing in the same words.
import { MODEL, ENDPOINT, PRICE_PER_MTOK, SENTENCE_QUESTIONS, sentenceRequests, sentenceReservation, readSentenceAnswers } from './wiki-odds.js';
import { STOP, MAX_TEXT, splitArticle, isFull } from '../../public/jev/demos/wiki/split.js';

export { MODEL, ENDPOINT, sentenceRequests, sentenceReservation, readSentenceAnswers };
export const TRU_VERSION = 'tru-3';
export const MIN_TEXT = 300;
export const MAX_PASTE = MAX_TEXT;
const MAX_BYTES = 4_000_000;
// The usual shape for a bot's User-Agent: it says what it is and links here.
const UA = 'Mozilla/5.0 (compatible; JevTru/0.1; +https://ai.rhyslindmark.com/jev/demos/tru)';

// ---------- the page as a whole ----------
// One request, read alongside the sentences. The kind is a Choice; the rest
// are yes/no questions a careful reader would ask of any page.
export const KINDS = {
  news_report: 'A news report: what happened, reported by a journalist.',
  opinion: 'An opinion piece, column, editorial or essay arguing a view.',
  research_paper: 'A research paper or preprint reporting a study.',
  explainer: 'An explainer, review or guide that summarizes what is known.',
  reference: 'A reference page, like an encyclopedia entry or documentation.',
  personal: 'A personal blog post, newsletter or forum post.',
  marketing: 'A press release, product page or other marketing.',
};
export const PAGE_QUESTIONS = [
  ['headline', 'Does the body of `page` support its title?',
    'The text backs up what the title claims.',
    'The title claims more than the text shows, or something else.'],
  ['sources', 'Does `page` name its sources or show evidence for its main claims?',
    'It cites studies, data, documents or named people.',
    'It asserts its main claims without saying where they come from.'],
  // Probed 2026-12-05 on seven pages: "Does `page` claim more than its
  // evidence shows?" came out 51-93% on everything; asking about the main
  // conclusion put Wikipedia's Pickleball at 22% and the Flat Earth FAQ at 93%.
  ['overclaims', 'Is the main conclusion of `page` stronger than the evidence it gives?',
    'Its main conclusion goes beyond what its evidence shows.',
    'Its main conclusion is no stronger than its evidence.'],
  ['one_sided', 'Does `page` give only one side of a question informed people disagree about?',
    'It leaves out serious objections or the other side.',
    'It presents the other side, or the question is not contested.'],
  // "Would a careful fact-checker find a factual error?" came out 46-97% on
  // every page (any long page has some slip). Asking about errors that matter
  // to the main point: 15-26% for a paper, an essay and Wikipedia, 52% for an
  // ACX post, 60% for NaturalNews, 91% for the Flat Earth FAQ.
  ['error', 'Does `page` get a fact wrong that matters to its main point?',
    'A claim central to its argument or story is false.',
    'Its central claims are accurate, even if a minor detail might be off.'],
  ['selling', 'Is `page` trying to sell a product, a service or an investment?',
    'It promotes something to buy or invest in.',
    'It does not sell anything.'],
  ['peer_reviewed', 'Is `page` a peer-reviewed research paper?',
    'Published in a journal or conference after review.',
    'A preprint, news story, blog post or anything else.'],
  ['ai_written', 'Was `page` mostly written by an AI?',
    'Its text reads like a language model wrote it.',
    'A person wrote it.'],
];

const isP = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const PAGE_CHARS = 60000;
export const PAGE_RESERVATION_MICROS = 2000;

export function pageRequest(page) {
  const questions = { kind: { type: 'choice', instructions: 'What kind of page is `page`?', criteria: KINDS } };
  for (const [id, q, yes, no] of PAGE_QUESTIONS) questions[id] = { type: 'noul', instructions: q, criteria: { true: yes, false: no } };
  return { model: MODEL, state: { page: { ...about(page), text: page.text.slice(0, PAGE_CHARS) } }, questions };
}

// A missing answer is an error, never a "no".
export function readPageAnswers(data) {
  const a = data?.answers || {};
  const probs = a.kind?.probabilities;
  if (!probs || !Object.keys(KINDS).every(k => isP(probs[k]))) throw new Error('no answer for the kind of page');
  const yes = {};
  for (const [id] of PAGE_QUESTIONS) {
    const v = a[id]?.noul;
    if (!isP(v)) throw new Error(`no answer for ${id}`);
    yes[id] = Math.round(v * 100);
  }
  const tokens = data?.usage?.input_tokens || 0;
  return {
    kinds: Object.keys(KINDS).map(k => [k, Math.round(probs[k] * 100)]).sort((x, y) => y[1] - x[1]),
    yes, usage: { tokens, cost: tokens * PRICE_PER_MTOK / 1e6 },
  };
}

// What the state says about the page, besides its text.
export function about(page) {
  const out = { title: page.title };
  if (page.site) out.site = page.site;
  if (page.url) out.url = page.url;
  if (page.byline) out.byline = page.byline;
  if (page.date) out.date = page.date;
  if (page.journal) out.journal = page.journal;
  return out;
}

// ---------- fetching a page ----------
// Only public http(s) pages: no credentials, no odd ports, no local or
// private addresses (Workers can't reach them anyway; this says so early).
export function validUrl(input) {
  if (typeof input !== 'string' || input.length > 2048) return null;
  let u;
  try { u = new URL(input.trim()); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return null;
  if (u.port && !['80', '443'].includes(u.port)) return null;
  const h = u.hostname.toLowerCase();
  if (!h.includes('.') || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.localhost') || h === 'localhost') return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith('[')) return null;
  u.hash = '';
  return u;
}

// arXiv's abstract and PDF links have a full-text HTML version for most
// papers since late 2023; read that, and fall back to the abstract page.
// PubMed Central articles: Europe PMC's API serves open-access full text as
// JATS XML, and it doesn't put a bot check in front of it the way PMC's own
// pages sometimes do. Falls back to the page itself.
const PMC = /^\/(?:pmc\/)?articles\/(PMC\d{4,10})\/?$/i;
export function candidates(u) {
  const pmc = (/^(www\.ncbi\.nlm\.nih\.gov|pmc\.ncbi\.nlm\.nih\.gov)$/.test(u.hostname) && u.pathname.match(PMC))
    || (u.hostname === 'europepmc.org' && u.pathname.match(/^\/article\/PMC\/(PMC\d{4,10})\/?$/i));
  if (pmc) return [new URL(`https://www.ebi.ac.uk/europepmc/webservices/rest/${pmc[1].toUpperCase()}/fullTextXML`), u];
  const m = u.hostname.match(/^(www\.)?arxiv\.org$/) && u.pathname.match(/^\/(abs|pdf|html)\/([\w./-]+?)(\.pdf)?\/?$/);
  if (m) {
    const id = m[2];
    return [new URL(`https://arxiv.org/html/${id}`), new URL(`https://arxiv.org/abs/${id}`)];
  }
  return [u];
}

export class FetchError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function readCapped(res) {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > MAX_BYTES) { await reader.cancel().catch(() => {}); break; }
    chunks.push(value);
  }
  const all = new Uint8Array(Math.min(n, MAX_BYTES));
  let at = 0;
  for (const c of chunks) { all.set(c.subarray(0, all.length - at), at); at += c.length; if (at >= all.length) break; }
  return new TextDecoder('utf-8', { fatal: false }).decode(all);
}

async function fetchOne(u, fetcher) {
  let url = u;
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetcher(url.toString(), {
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', 'Accept-Language': 'en' },
      redirect: 'manual', signal: AbortSignal.timeout(12000),
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      await res.body?.cancel().catch(() => {});
      const next = validUrl(new URL(res.headers.get('Location') || '', url).toString());
      if (!next) throw new FetchError('The page redirected somewhere Tru won’t follow.', 400);
      url = next;
      continue;
    }
    return { res, url };
  }
  throw new FetchError('The page redirected too many times.', 502);
}

// The page as { url, title, site, byline, date, journal, text, id }, text in
// split.js's format: one paragraph a line, headings as "== Heading ==".
export async function fetchPage(input, fetcher = fetch) {
  const list = candidates(input);
  let last;
  for (const c of list) {
    let got;
    try { got = await fetchOne(c, fetcher); }
    catch (e) { if (e instanceof FetchError) throw e; last = new FetchError('The site could not be reached.', 502); continue; }
    const { res, url } = got;
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      last = res.status === 401 || res.status === 403 || res.status === 429
        ? new FetchError(`${url.hostname} doesn’t let servers read its pages (HTTP ${res.status}). Paste the text instead.`, 422)
        : new FetchError(`${url.hostname} answered HTTP ${res.status}.`, res.status === 404 ? 404 : 502);
      if (c !== list[list.length - 1]) continue;
      throw last;
    }
    const type = (res.headers.get('Content-Type') || '').toLowerCase();
    if (type.includes('pdf')) {
      await res.body?.cancel().catch(() => {});
      throw new FetchError('Tru can’t read PDFs yet. Open the paper’s HTML page, or paste the text.', 415);
    }
    if (type && !/html|xml|text\/plain/.test(type)) {
      await res.body?.cancel().catch(() => {});
      throw new FetchError(`That link is ${type.split(';')[0]}, not a page Tru can read.`, 415);
    }
    const body = await readCapped(res);
    // A bot check instead of the page.
    const shown = (body.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim();
    if (/^(client challenge|just a moment|attention required|access denied|are you a robot|robot or human|security check|verify you are human|please wait|checking your browser|recaptcha)/i.test(shown) || /captcha-delivery|cf-chl-|challenges\.cloudflare\.com\/turnstile/i.test(body.slice(0, 20000)) && body.length < 60000) {
      throw new FetchError(`${url.hostname} showed Tru a bot check instead of the page. Paste the text instead.`, 422);
    }
    let page;
    if (url.hostname === 'www.ebi.ac.uk' && url.pathname.endsWith('/fullTextXML')) {
      page = extract(jatsToHtml(body));
      page.url = input.toString();
      page.site = 'PubMed Central';
      return await finish(page);
    }
    if (type.includes('text/plain')) page = { title: url.pathname.split('/').pop() || url.hostname, text: plainToText(body) };
    else {
      page = extract(body);
      if (keepProse(page.text).length < 2000) {
        const loose = extract(body, { classes: false });
        if (keepProse(loose.text).length > keepProse(page.text).length * 2) page = loose;
      }
    }
    page.url = url.toString();
    page.site ||= url.hostname.replace(/^www\./, '');
    return await finish(page);
  }
  throw last || new FetchError('The page could not be read.', 502);
}

// Pasted text: paragraphs are lines; Markdown "#" lines become headings.
export function plainToText(text) {
  return text.replace(/\r\n?/g, '\n').split('\n').map(line => {
    const t = line.replace(/\s+/g, ' ').trim();
    const head = t.match(/^#{1,4}\s+(.+?)\s*#*$/);
    return head ? `== ${head[1]} ==` : t;
  }).filter(Boolean).join('\n');
}

export async function pastedPage({ text, title, url }) {
  const u = url ? validUrl(url) : null;
  const page = { title: (typeof title === 'string' && title.trim().slice(0, 300)) || null, text: plainToText(text), pasted: true };
  if (u) { page.url = u.toString(); page.site = u.hostname.replace(/^www\./, ''); }
  // With no title, the first short line stands in for one.
  if (!page.title) {
    const first = page.text.split('\n')[0] || '';
    page.title = first.length <= 200 && !isFull(first) ? first.replace(/^== | ==$/g, '') : page.site || 'Pasted text';
  }
  return finish(page);
}

async function finish(page) {
  page.text = keepProse(page.text).slice(0, MAX_TEXT);
  const bytes = new TextEncoder().encode(`${TRU_VERSION}\n${page.url || ''}\n${page.text}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  page.id = [...digest.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
  page.revid = page.id;
  return page;
}

// Cuts reference lists and the like off the end, then keeps headings and the
// paragraphs that hold at least one full sentence. Menus, buttons, captions
// and bylines have none, so a page's chrome mostly falls away here.
const TAIL = /\n==+ ?(Acknowledg(e)?ments?|Author contributions?|Competing interests?|Conflicts? of interest|Data availability|Code availability|Funding|Related (articles|stories|content|coverage)|More (from|on) .{0,40}|Read more|Recommended|Comments?|Supplementary (information|materials?)|Ethics declarations|Additional information|Rights and permissions|About (this article|the authors?)|Appendix) ?==+/i;
export function keepProse(text) {
  const body = text.split(STOP)[0].split(TAIL)[0];
  const out = [];
  for (const line of body.split('\n')) {
    if (/^==+ .+ ==+$/.test(line)) { out.push(line); continue; }
    if (!line.trim()) continue;
    if (splitArticle(line).sentences.some(s => s.full)) out.push(line);
  }
  // A heading with nothing under it goes.
  return out.filter((l, i) => !/^==/.test(l) || (out[i + 1] && !/^==/.test(out[i + 1]))).join('\n').trim();
}

// ---------- JATS (journal XML) to HTML ----------
// Just enough to hand extract() a page: the title, authors, journal and date
// as citation meta tags, then the abstract and body with <sec><title> as
// headings. Figures, tables, citations and the back matter go.
const metaTag = (name, value) => (value ? `<meta name="${name}" content="${value.replace(/<[^>]+>/g, '').replace(/"/g, '&quot;').trim()}">` : '');
export function jatsToHtml(xml) {
  const front = xml.match(/<article-meta\b[\s\S]*?<\/article-meta>/i)?.[0] || '';
  const title = front.match(/<article-title\b[^>]*>([\s\S]*?)<\/article-title>/i)?.[1] || '';
  const authors = [...front.matchAll(/<contrib\b[^>]*contrib-type="author"[^>]*>[\s\S]*?<\/contrib>|<contrib>[\s\S]*?<\/contrib>/gi)]
    .map(m => { const g = m[0].match(/<given-names\b[^>]*>([\s\S]*?)<\/given-names>/i)?.[1]; const f = m[0].match(/<surname\b[^>]*>([\s\S]*?)<\/surname>/i)?.[1]; return f ? `${g ? `${g} ` : ''}${f}` : null; })
    .filter(Boolean);
  const journal = xml.match(/<journal-title\b[^>]*>([\s\S]*?)<\/journal-title>/i)?.[1];
  const pub = front.match(/<pub-date\b[^>]*>([\s\S]*?)<\/pub-date>/i)?.[1] || '';
  const year = pub.match(/<year>(\d{4})<\/year>/)?.[1];
  const abstract = front.match(/<abstract\b(?![^>]*abstract-type="(?:graphical|teaser)")[^>]*>([\s\S]*?)<\/abstract>/i)?.[1] || '';
  const body = xml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] || '';
  const clean = x => x
    .replace(/<(fig|table-wrap|ref-list|fn-group|supplementary-material|disp-formula|graphic|media|alternatives)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<xref\b[^>]*>[\s\S]*?<\/xref>/gi, '')
    .replace(/<label\b[^>]*>[\s\S]*?<\/label>/gi, '')
    .replace(/<title\b[^>]*>([\s\S]*?)<\/title>/gi, '<h2>$1</h2>')
    .replace(/\s*[\[(]\s*[,;–-]*\s*[\])]/g, '');
  return `<html><head>${metaTag('citation_title', title)}${authors.map(a => metaTag('citation_author', a)).join('')}${metaTag('citation_journal_title', journal)}${metaTag('citation_publication_date', year)}</head>`
    + `<body><article>${abstract ? `<h2>Abstract</h2>${clean(abstract)}` : ''}${clean(body)}</article></body></html>`;
}

// ---------- HTML to text ----------
// No DOM in a Worker, so this is a small tolerant reader: meta tags for the
// title and byline, then the page's <article> (or <main>, or <body>) with the
// chrome cut out, block tags turned into lines and h1-h4 into headings.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', middot: '·', times: '×', minus: '−', deg: '°', copy: '©', reg: '®', trade: '™', eacute: 'é', egrave: 'è', aacute: 'á', oacute: 'ó', iacute: 'í', uacute: 'ú', ntilde: 'ñ', ouml: 'ö', uuml: 'ü', auml: 'ä', ccedil: 'ç', thinsp: ' ', ensp: ' ', emsp: ' ', zwj: '', zwnj: '', shy: '' };
export const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }
  return ENTITIES[e.toLowerCase()] ?? m;
});

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? decode(m[2] ?? m[3] ?? m[4] ?? '') : null;
}

function metas(html) {
  const head = html.slice(0, 300000);
  const out = {};
  for (const tag of head.match(/<meta\b[^>]*>/gi) || []) {
    const key = (attr(tag, 'property') || attr(tag, 'name') || attr(tag, 'itemprop') || '').toLowerCase();
    const value = attr(tag, 'content');
    if (!key || !value) continue;
    (out[key] ||= []).push(value.trim());
  }
  return out;
}

const DROP_TAGS = ['script', 'style', 'noscript', 'svg', 'template', 'iframe', 'canvas', 'video', 'audio', 'object', 'select', 'button', 'nav', 'header', 'footer', 'aside', 'form', 'figure', 'dialog', 'menu'];
const DROP_CLASS = /\b(ltx_bibliography|ltx_page_footer|ltx_page_header|ltx_role_footnote|ltx_note|references?|reflist|bibliography|footnotes?|sidebar|related|recommend|newsletter|subscribe|promo|advert|social|share|comments?|breadcrumbs?|cookie|paywall|byline|caption|figcaption|toc|table-of-contents|skip-link|visually-hidden|sr-only)\b/i;

// Removes <tag ...>...</tag> blocks, nested ones too, by counting.
function dropBlocks(html, test) {
  const re = /<(\/?)([a-z][a-z0-9-]*)\b([^>]*)>/gi;
  let out = '', last = 0, depth = 0, name = null, m;
  while ((m = re.exec(html))) {
    const [whole, close, tagRaw, rest] = m;
    const tag = tagRaw.toLowerCase();
    if (name) {
      if (tag === name && !rest.endsWith('/')) depth += close ? -1 : 1;
      if (depth === 0) { name = null; last = m.index + whole.length; }
      continue;
    }
    if (!close && !rest.endsWith('/') && !/^(br|hr|img|input|meta|link|source|wbr)$/.test(tag) && test(tag, rest)) {
      out += html.slice(last, m.index);
      name = tag; depth = 1;
    }
  }
  return name ? out : out + html.slice(last);
}

function largest(html, tag) {
  const re = new RegExp(`<${tag}\\b[^>]*>`, 'gi');
  let best = null, m;
  while ((m = re.exec(html))) {
    // Find this element's end by counting nested ones.
    const inner = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
    inner.lastIndex = m.index + m[0].length;
    let depth = 1, n;
    while (depth && (n = inner.exec(html))) depth += n[1] ? -1 : 1;
    const end = n ? n.index : html.length;
    const chunk = html.slice(m.index + m[0].length, end);
    const len = chunk.replace(/<[^>]+>/g, '').length;
    if (!best || len > best.len) best = { chunk, len };
  }
  return best;
}

// With classes: false, only tags are cut, not class names like "share" or
// "related"; fetchPage retries that way when the first pass keeps too little.
export function extract(html, { classes = true } = {}) {
  const meta = metas(html);
  const first = k => meta[k]?.[0];
  const titleTag = decode((html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim());
  const title = first('citation_title') || first('og:title') || first('twitter:title') || first('dc.title') || titleTag || 'Untitled page';
  const authors = meta.citation_author || meta['article:author']?.filter(a => !/^https?:/.test(a)) || meta.author || meta['dc.creator'] || meta['parsely-author'];
  const byline = authors?.length ? (authors.length > 3 ? `${authors.slice(0, 3).join(', ')} and others` : authors.join(', ')) : null;
  const date = first('citation_publication_date') || first('citation_date') || first('article:published_time') || first('dc.date') || first('date') || null;

  let body = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  // Math keeps its plain-text form (arXiv's LaTeXML pages carry it as alttext).
  body = body.replace(/<math\b([^>]*)>[\s\S]*?<\/math>/gi, (m, a) => ` ${attr(`<math${a}>`, 'alttext') || ''} `);
  body = body.replace(/<sup\b[^>]*>\s*(<a\b[^>]*>)?\s*\[?\d+([,–-]\d+)*\]?\s*(<\/a>)?\s*<\/sup>/gi, '');
  body = (body.match(/<body\b[^>]*>([\s\S]*)<\/body>/i)?.[1]) ?? body;
  body = dropBlocks(body, (tag, rest) => DROP_TAGS.includes(tag)
    || (classes && DROP_CLASS.test(attr(`<x ${rest}>`, 'class') || ''))
    || /\saria-hidden\s*=\s*["']?true/i.test(rest) || /\shidden(\s|=|\/?$)/i.test(rest)
    || /\srole\s*=\s*["']?(navigation|banner|contentinfo|complementary)/i.test(rest));
  const pick = largest(body, 'article');
  const main = largest(body, 'main');
  const total = body.replace(/<[^>]+>/g, '').length;
  // An <article> that holds a fair share of the page is the story; a small one
  // is usually a teaser card.
  if (pick && pick.len > Math.max(1500, total * 0.25)) body = pick.chunk;
  else if (main && main.len > total * 0.25) body = main.chunk;

  let text = body
    .replace(/\s+/g, ' ')
    .replace(/<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (m, n, inner) => {
      const h = decode(inner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      return h ? `\n== ${h.replace(/=+/g, '')} ==\n` : '\n';
    })
    .replace(/<(br|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/?(p|div|section|article|main|li|ul|ol|dl|dt|dd|blockquote|pre|table|tr|h[5-6]|figcaption|details|summary)\b[^>]*>/gi, '\n')
    .replace(/<\/?t[dh]\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  // Removed citation marks leave a space before the punctuation.
  text = decode(text).split('\n').map(l => l.replace(/[ \t\u00a0]+/g, ' ').replace(/ ([.,;:!?)\]])/g, '$1').trim()).filter(Boolean).join('\n');
  // A heading that repeats the title goes, and so do license lines.
  const same = h => h.toLowerCase().replace(/\W+/g, '') === title.toLowerCase().replace(/\W+/g, '');
  text = text.split('\n').filter(l => {
    const h = l.match(/^== (.*) ==$/);
    if (h) return !same(h[1]);
    return !(/creative commons|licensed under|all rights reserved|hereby grants permission/i.test(l) && l.length < 600) && !/^(©|copyright\b)/i.test(l);
  }).join('\n');
  return {
    title: title.replace(/\s+/g, ' ').trim().slice(0, 300),
    site: first('og:site_name') || first('application-name') || null,
    byline, date: date && date.slice(0, 40), journal: first('citation_journal_title') || first('citation_conference_title') || null,
    text,
  };
}

export const cacheKey = page => `https://tru.cache/${TRU_VERSION}/${MODEL}/${page.id}`;
export { SENTENCE_QUESTIONS, splitArticle };

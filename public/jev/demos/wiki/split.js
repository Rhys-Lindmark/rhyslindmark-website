// Splits a Wikipedia article's plain text into sections and sentences.
// Shared by the page and by /api/jev/wiki (functions/_lib/wiki-odds.js), so
// both cut the same text into the same sentences: the API returns one row of
// odds per sentence plus a short hash of it, and the page lines them up with
// its own copy by hash.

// Reference sections come last; everything from the first one on is dropped.
export const STOP = /\n==+ ?(See also|References|Notes|External links|Further reading|Citations|Sources|Bibliography|Footnotes|Works cited|Notes and references) ?==+/i;
export const MAX_TEXT = 80000;
export const MAX_SENTENCES = 900;
const MIN_SENTENCE = 20;

// The plain text the page and the API both read (TextExtracts, explaintext,
// exsectionformat=wiki).
export const cleanExtract = extract => extract.split(STOP)[0].trim();

// Words that end in a full stop without ending a sentence.
const ABBREV = new Set('mr mrs ms dr st jr sr prof gen col lt sgt capt gov sen rep rev fr mt no nos vol fig figs vs v c ca approx est etc e.g i.e u.s u.k u.n a.m p.m inc ltd co corp bros jan feb mar apr jun jul aug sep sept oct nov dec b.c a.d b.c.e c.e op cf al'.split(' '));

function sentencesOf(para) {
  const out = [];
  let start = 0;
  const end = /[.!?]["”’')\]]*\s+/g;
  let m;
  while ((m = end.exec(para))) {
    const next = para[m.index + m[0].length];
    if (!next || !/["“‘(\[A-Z0-9]/.test(next)) continue;
    const word = para.slice(start, m.index + 1).match(/(\S+)$/)?.[1].replace(/^["“‘(\[]+/, '').toLowerCase() || '';
    const bare = word.replace(/\.$/, '');
    if (para[m.index] === '.' && (ABBREV.has(bare) || /^[a-z]$/.test(bare) || /^([a-z]\.)+[a-z]$/.test(bare))) continue;
    out.push(para.slice(start, m.index + m[0].trimEnd().length).trim());
    start = m.index + m[0].length;
  }
  out.push(para.slice(start).trim());
  // A fragment too short to judge joins the sentence before it.
  const merged = [];
  for (const s of out.filter(Boolean)) {
    if (s.length < MIN_SENTENCE && merged.length) merged[merged.length - 1] += ` ${s}`;
    else merged.push(s);
  }
  return merged.filter(s => s.length >= MIN_SENTENCE);
}

export const normalize = s => s.replace(/\s+/g, ' ').trim();

// A full sentence: starts like one, ends like one, and has at least four
// words. List items, captions and lead-ins like "The four papers are:" stay
// in the text Jev reads but get no answers of their own.
export const isFull = s => /^["“‘(\[]?[A-Z0-9]/.test(s) && /[.!?]["”’')\]]*$/.test(s) && s.split(/\s+/).length >= 4;

// FNV-1a, 32-bit, base 36: short and the same in every runtime.
export function hash(s) {
  let h = 0x811c9dc5;
  const t = normalize(s);
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

// { sections: [heading], sentences: [{ section, paragraph, text, h, full }] }.
// The lead section is "Introduction".
export function splitArticle(text) {
  const sections = ['Introduction'];
  const sentences = [];
  let paragraph = 0;
  for (const line of text.slice(0, MAX_TEXT).split('\n')) {
    const head = line.match(/^(=+)\s*(.+?)\s*\1\s*$/);
    if (head) { sections.push(head[2]); continue; }
    if (!line.trim()) continue;
    paragraph++;
    for (const s of sentencesOf(line.trim())) {
      if (sentences.length >= MAX_SENTENCES) return { sections, sentences, truncated: true };
      sentences.push({ section: sections.length - 1, paragraph, text: s, h: hash(s), full: isFull(s) });
    }
  }
  return { sections, sentences, truncated: text.length > MAX_TEXT };
}

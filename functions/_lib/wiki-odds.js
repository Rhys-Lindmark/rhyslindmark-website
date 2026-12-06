// Wiki Odds (/jev/demos/wiki): the questions Jev answers about a Wikipedia
// article, the server-side article fetch, and the code that reads the answers.
// Used by functions/api/jev/wiki.js, by the recorder
// (public/jev/demos/wiki/record.mjs) and by the tests, so the wording tested is
// the wording shipped. A copy also drives the Chrome extension in the jev repo
// (jev/wiki-odds/questions.js); change both together.
//
// Jev makes judgments; code decides what to show. One request per article:
//   - `kind`: a Choice, what sort of subject the article is about;
//   - every pack's yes/no questions, asked speculatively in the same request
//     (questions are cheap and the article is read once).
// The page shows the general pack and the pack for the top kind; the other
// answers stay one click away. A reader's own questions go in a second,
// smaller request so the first stays cacheable.
//
// The questions are things an article implies but rarely states as a fact you
// could look up in an infobox. A lookup beats odds for "when was she born?".

import { STOP, splitArticle, normalize, hash, isFull } from '../../public/jev/demos/wiki/split.js';

export const MODEL = 'jev-1.14.0';
export const ENDPOINT = 'https://api.typesafe.ai/v1/systemone';
export const PRICE_PER_MTOK = 0.042; // input only; output is free
// Bump when any question's wording changes, so cached answers aren't reused.
export const QUESTIONS_VERSION = 'wq-3';
export const MAX_CUSTOM = 10;
export const MAX_CUSTOM_CHARS = 200;
// Jev 1.14 reads 32k tokens per question; about 4.4 characters a token on
// Wikipedia text, so 80k characters stays well inside it.
export const MAX_TEXT = 80000;
export const MIN_TEXT = 300;
// Worst case: 80k characters (~18k tokens) plus ~3k tokens of questions is
// about $0.0009. Reserve $0.002 a call against the shared /jev budget.
export const WIKI_RESERVATION_MICROS = 2000;
const UA = 'WikiOdds/0.1 (https://ai.rhyslindmark.com/jev/demos/wiki)';

export const KINDS = {
  person: 'A single real or fictional person or character.',
  place: 'A place: a country, empire or other state (present or historical), a city, region, building, landmark or natural feature.',
  organization: 'An organization: a company, government agency, political party, team, band, school or charity. A country or empire is a place.',
  event: 'An event: a war, disaster, election, discovery, festival or other thing that happened.',
  creative_work: 'A creative work: a book, film, TV series, album, song, game or artwork.',
  living_thing: 'A kind of animal, plant, fungus or other living thing.',
  topic: 'An idea, field, technology, object, substance or other topic that is none of the above.',
};
export const KIND_LABELS = {
  person: 'a person', place: 'a place', organization: 'an organization', event: 'an event',
  creative_work: 'a creative work', living_thing: 'a living thing', topic: 'a topic',
};
export const PACKS = {
  general: [
    ['kid_interest', 'Would a curious ten-year-old find {t} interesting?',
      'A typical ten-year-old would want to hear more about it.',
      'A typical ten-year-old would find it dull or hard to follow.'],
  ],
  person: [
    ['founded', 'Did {t} ever found an organization, such as a company, charity or band?',
      'They started or co-founded an organization.',
      'They worked inside organizations others started, or none at all.'],
    ['head_start', 'Did {t} start life with family money or connections?',
      'Born into wealth, nobility or an influential family.',
      'Grew up in an ordinary or poor household.'],
    ['famous_young', 'Did {t} become well known before turning 30?',
      'They were widely known in their twenties or earlier.',
      'Fame came at 30 or later, or never.'],
    ['self_taught', 'Was {t} largely self-taught in what they are known for?',
      'They learned their craft mostly on their own, without formal training.',
      'They trained formally, at a school, university or apprenticeship.'],
    ['scandal', 'Was {t} part of a public scandal?',
      'They were at the center of a widely reported scandal.',
      'Their public life had no notable scandal.'],
    ['remembered_well', 'Is {t} remembered mostly favorably?',
      'Most accounts of them are admiring.',
      'Most accounts are critical, or they are notorious.'],
  ],
  place: [
    ['worth_trip', 'Would a typical traveler think {t} is worth a special trip?',
      'Travelers go out of their way to see it.',
      'Few people would travel just to see it.'],
    ['was_capital', 'Was {t} ever the capital of a country, state or empire?',
      'It served as a seat of government at some point.',
      'It has never been a capital.'],
    ['growing', 'Is the population of {t} growing?',
      'Its population has been rising in recent counts.',
      'Its population is flat, shrinking, or it has no residents.'],
    ['war_fought', 'Has fighting in a war taken place at {t}?',
      'A battle, siege or bombing happened there.',
      'No war has been fought there.'],
    ['known_food', 'Is {t} known for a particular food or drink?',
      'A dish, drink or ingredient is closely tied to it.',
      'No food or drink is associated with it.'],
    ['remote', 'Is {t} far from any major city?',
      'It is hours from the nearest big city, or hard to get to.',
      'It is a city itself, or close to one.'],
  ],
  organization: [
    ['still_running', 'Does {t} still operate today?',
      'It is active now.',
      'It has closed, been dissolved or been absorbed into another organization.'],
    ['founder_led', 'Is {t} still led by one of its founders?',
      'A founder is its current leader.',
      'Its founders have left, retired or died.'],
    ['growing', 'Is {t} growing?',
      'In recent years it has gained revenue, members, staff or reach.',
      'It is shrinking, stagnant or closed.'],
    ['legal_trouble', 'Has {t} faced major legal trouble?',
      'It faced a big lawsuit, fine, criminal case or action by a regulator.',
      'It has had no notable legal trouble.'],
    ['public_company', 'Is {t} a publicly traded company?',
      'Its shares trade on a stock exchange.',
      'It is private, nonprofit, governmental or not a company.'],
    ['household_name', 'Would most adults in its home country recognize the name {t}?',
      'It is a household name there.',
      'Mostly only specialists or locals know it.'],
  ],
  event: [
    ['turning_point', 'Did {t} change the course of what came after it?',
      'Later history, or its field, went differently because of it.',
      'Things went on much as before.'],
    ['mistake', 'Is {t} widely remembered as a mistake?',
      'Most accounts call it a blunder, a failure or a wrong decision.',
      'It is remembered as a success, or as something nobody chose.'],
    ['preventable', 'Could {t} plausibly have been prevented?',
      'Different choices by the people involved could have stopped it.',
      'It was unavoidable, or nobody would have wanted to prevent it.'],
    ['deadly', 'Did more than a thousand people die because of {t}?',
      'The death toll was over a thousand.',
      'Fewer than a thousand died, or nobody died.'],
    ['still_felt', 'Are the effects of {t} still felt today?',
      'It still shapes how people live, work or govern.',
      'Its effects have faded.'],
    ['surprise', 'Did {t} take most people by surprise?',
      'Few saw it coming.',
      'It was planned, scheduled or widely expected.'],
  ],
  creative_work: [
    ['sleeper', 'Was {t} overlooked at first and appreciated more later?',
      'Its reputation grew well after release.',
      'It was well received from the start, or is still overlooked.'],
    ['critics', 'Did critics praise {t}?',
      'Reviews were mostly positive.',
      'Reviews were mixed or negative.'],
    ['hit', 'Was {t} a commercial success?',
      'It sold well or made a profit.',
      'It lost money or sold poorly.'],
    ['influential', 'Did {t} influence later works?',
      'Later creators copied, referenced or credited it.',
      'It left little mark on later work.'],
    ['kid_ok', 'Is {t} suitable for children?',
      'A parent could share it with a young child.',
      'It has violence, sex or themes meant for adults.'],
    ['adaptation', 'Is {t} an adaptation of an earlier work?',
      'It retells a book, play, film, game or other earlier work.',
      'It is an original work.'],
  ],
  living_thing: [
    ['dangerous', 'Is {t} dangerous to humans?',
      'It can seriously injure, poison or kill a person.',
      'It is harmless to people.'],
    ['threatened', 'Is {t} threatened with extinction?',
      'Its numbers are falling toward extinction.',
      'It is common or stable.'],
    ['pet', 'Do people keep {t} as pets?',
      'It is kept as a pet or a house plant.',
      'People do not keep it at home.'],
    ['eaten', 'Do people eat {t}?',
      'It is food somewhere in the world.',
      'People do not eat it.'],
    ['easy_to_see', 'Could an ordinary person easily see {t} in the wild?',
      'It is common where people live or visit.',
      'It is rare, hidden, tiny or lives somewhere remote.'],
    ['surprising_trait', 'Does {t} have a trait most people would find surprising?',
      'It does something most people would not expect.',
      'Nothing about it would surprise a typical person.'],
  ],
  topic: [
    ['everyday', 'Do most people encounter {t} in everyday life?',
      'It is part of ordinary daily life for most people.',
      'Most people rarely or never come across it.'],
    ['explain_simply', 'Could {t} be explained to a ten-year-old in two sentences?',
      'A short, simple explanation would get the main idea across.',
      'It needs background a child would not have.'],
    ['experts_disagree', 'Do experts still disagree about {t}?',
      'There is open debate among specialists.',
      'Specialists broadly agree about it.'],
    ['old', 'Has {t} existed for more than 100 years?',
      'It goes back more than a century.',
      'It is newer than that.'],
    ['spreading', 'Is {t} becoming more common?',
      'Its use, practice or prevalence is rising.',
      'It is stable, declining or obsolete.'],
    ['misunderstood', 'Is {t} commonly misunderstood?',
      'Popular beliefs about it are often wrong.',
      'Most people understand it correctly.'],
  ],
};
export const PACK_LABELS = {
  general: 'About this page', person: 'If a person', place: 'If a place',
  organization: 'If an organization', event: 'If an event', creative_work: 'If a creative work',
  living_thing: 'If a living thing', topic: 'If a topic',
};

// Graded questions (Scores, five levels each, lowest first). Importance is
// decomposed into five judgments a person could make at a glance; code
// combines them (importance(), below) with weights fitted on Wikipedia's own
// Vital articles tiers. `importance.direct` asks the whole thing at once and is
// kept as the baseline the decomposition has to beat.
export const SCORES = {
  'importance.reach': ['How many people\u2019s lives has {t} affected, directly or through what it led to?', [
    'Very few: a family, a small group or one small place.',
    'A community: a town, a company, a school or a small field.',
    'About a country\u2019s worth of people, or everyone in one large field.',
    'People in many countries, or in several major fields.',
    'Most of humanity.']],
  'importance.lasting': ['For how long has {t} mattered?', [
    'A few years or less.',
    'About a decade or a generation.',
    'About a century.',
    'Several centuries.',
    'For most or all of human history, or longer.']],
  'importance.without': ['How different would the world be today without {t}?', [
    'No noticeable difference outside a small circle.',
    'One niche, town or small field would be different.',
    'One country or one major field would be clearly different.',
    'Many countries or fields would be clearly different.',
    'The modern world would be unrecognizable.']],
  'importance.known': ['How widely known is {t}?', [
    'Only specialists or locals have heard of it.',
    'Enthusiasts and people in its field know it.',
    'Most educated people in its own country know it.',
    'Most educated adults around the world know it.',
    'Nearly everyone in the world knows it.']],
  'importance.builds_on': ['How much other knowledge builds on {t}?', [
    'None: it is a self-contained detail.',
    'A few closely related topics refer to it.',
    'A whole subfield depends on it.',
    'A whole major field depends on it.',
    'Many fields across human knowledge depend on it.']],
  'importance.direct': ['How important is {t}?', [
    'Not important: a minor or obscure subject.',
    'Somewhat important within its niche.',
    'Important within its field or its country.',
    'Very important: a major subject of world knowledge.',
    'One of the most important subjects in human knowledge.']],
  'facet.divisive': ['How divided are people about {t} today?', [
    'Nobody disagrees about it.',
    'Some mild differences of opinion.',
    'Real debate, but mostly calm.',
    'Heated, lasting arguments in some countries.',
    'One of the most bitterly divisive subjects in the world.']],
  'facet.difficulty': ['How hard is it for a general reader to understand {t}?', [
    'Anyone could understand it right away.',
    'Easy with a short explanation.',
    'Takes some background, like a high-school class.',
    'Needs university-level study.',
    'Hard even for specialists.']],
};

// Choices pick one option, so each is paired with a yes/no question asking
// whether any option fits: "timeless" and "global" are real answers.
export const CHOICES = {
  'facet.era': ['When did {t} matter most?', {
    prehistory: 'Before written history.',
    ancient: 'Ancient times, before about 500 AD.',
    medieval: 'The Middle Ages, about 500 to 1500.',
    early_modern: 'About 1500 to 1800.',
    nineteenth_century: 'The 1800s.',
    twentieth_century: 'The 1900s.',
    twenty_first_century: 'Since 2000.'}],
  'facet.region': ['Which part of the world is {t} most tied to?', {
    europe: 'Europe.',
    north_america: 'The United States and Canada.',
    latin_america: 'Mexico, Central and South America, and the Caribbean.',
    middle_east: 'The Middle East and North Africa.',
    sub_saharan_africa: 'Africa south of the Sahara.',
    russia_central_asia: 'Russia and Central Asia.',
    south_asia: 'India, Pakistan, Bangladesh and their neighbors.',
    east_asia: 'China, Japan, Korea and their neighbors.',
    southeast_asia: 'Indonesia, Vietnam, Thailand, the Philippines and their neighbors.',
    oceania: 'Australia, New Zealand and the Pacific islands.'}],
};
export const COMPANIONS = {
  'facet.era_specific': ['Is {t} tied to one period of history?',
    'It belongs to a particular time, such as a war, a person\u2019s life, an empire or an art style.',
    'It is timeless or spans all of history, such as a chemical element, a mountain or an idea like love.'],
  'facet.region_specific': ['Is {t} tied to one part of the world?',
    'It belongs to a particular country or region.',
    'It is global or not tied to a place, such as mathematics, the ocean or a worldwide religion.'],
};

// How the five importance judgments combine: the average of each Score's
// expected level (0 to 4), mapped to Wikipedia's Vital tiers. From
// scripts/wiki-odds/importance/fit.mjs (results.json beside it): on 270
// held-out articles the average ranks them against the Vital tiers with
// Spearman 0.91; the one direct question gets 0.88. Fitted weights did no
// better and came out negative for two parts, so the weights are equal.
export const IMPORTANCE_MODEL = {"parts":["importance.reach","importance.lasting","importance.without","importance.known","importance.builds_on"],"weights":[0.2,0.2,0.2,0.2,0.2],"intercept":0,"min":0,"max":4,"tiers":[{"from":3.6392,"label":"top 100"},{"from":3.0803,"label":"top 1,000"},{"from":2.4308,"label":"top 10,000"},{"from":1.6829,"label":"top 50,000"},{"from":-1000000000,"label":"beyond the top 50,000"}],"fitted_on":"309 Wikipedia articles with Vital tiers; held-out Spearman 0.91 (direct question 0.88)"};

const fill = (text, title) => text.replaceAll('{t}', title);
// A reader's question can say "they" or "this"; naming the article's subject
// in the same question tells Jev what that means.
export const customInstructions = (q, title) => `${q.trim()}\n\n(The question is about ${title}, the subject of \`page\`.)`;

const pageState = page => ({ page: { wiki: 'Wikipedia', title: page.title, text: page.text.slice(0, MAX_TEXT) } });

export function packRequest(page) {
  const questions = {
    kind: { type: 'choice', instructions: `What sort of subject is ${page.title}, the subject of \`page\`?`, criteria: KINDS },
  };
  for (const [pack, items] of Object.entries(PACKS)) {
    for (const [id, q, yes, no] of items) {
      questions[`${pack}.${id}`] = { type: 'noul', instructions: fill(q, page.title), criteria: { true: yes, false: no } };
    }
  }
  for (const [id, [q, levels]] of Object.entries(SCORES)) questions[id] = { type: 'score', instructions: fill(q, page.title), criteria: levels };
  for (const [id, [q, options]] of Object.entries(CHOICES)) questions[id] = { type: 'choice', instructions: fill(q, page.title), criteria: options };
  for (const [id, [q, yes, no]] of Object.entries(COMPANIONS)) questions[id] = { type: 'noul', instructions: fill(q, page.title), criteria: { true: yes, false: no } };
  return { model: MODEL, state: pageState(page), questions };
}

export function customRequest(page, custom) {
  const questions = {};
  custom.forEach((q, i) => { questions[`custom_${i}`] = { type: 'noul', instructions: customInstructions(q, page.title) }; });
  return { model: MODEL, state: pageState(page), questions };
}

const isP = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const usage = data => { const tokens = data?.usage?.input_tokens || 0; return { tokens, cost: tokens * PRICE_PER_MTOK / 1e6 }; };

// A missing answer is an error, never a "no": these throw.
export function readPackAnswers(page, data) {
  const a = data?.answers || {};
  const probs = a.kind?.probabilities;
  if (!probs || !Object.keys(KINDS).every(k => isP(probs[k]))) throw new Error('no answer for the kind of page');
  const kinds = Object.keys(KINDS).map(k => [k, probs[k]]).sort((x, y) => y[1] - x[1]);
  const rows = [];
  for (const [pack, items] of Object.entries(PACKS)) {
    for (const [id, q] of items) {
      const p = a[`${pack}.${id}`]?.noul;
      if (!isP(p)) throw new Error(`no answer for ${pack}.${id}`);
      rows.push({ id: `${pack}.${id}`, pack, text: fill(q, page.title), p });
    }
  }
  const scores = {};
  for (const [id, [, levels]] of Object.entries(SCORES)) {
    const probs = levels.map((_, i) => a[id]?.probabilities?.[String(i)]);
    if (!probs.every(isP)) throw new Error(`no answer for ${id}`);
    scores[id] = probs;
  }
  const choices = {};
  for (const [id, [, options]] of Object.entries(CHOICES)) {
    const probs = a[id]?.probabilities;
    if (!probs || !Object.keys(options).every(k => isP(probs[k]))) throw new Error(`no answer for ${id}`);
    choices[id] = Object.keys(options).map(k => [k, probs[k]]).sort((x, y) => y[1] - x[1]);
  }
  const companions = {};
  for (const id of Object.keys(COMPANIONS)) {
    const p = a[id]?.noul;
    if (!isP(p)) throw new Error(`no answer for ${id}`);
    companions[id] = p;
  }
  return { kind: kinds[0][0], kinds, rows, scores, choices, companions, importance: importance(scores), usage: usage(data) };
}

// A Score's expected level: each level number times its probability, summed.
export const expected = probs => probs.reduce((sum, p, i) => sum + p * i, 0);
export const IMPORTANCE_PARTS = ['importance.reach', 'importance.lasting', 'importance.without', 'importance.known', 'importance.builds_on'];

// The fitted combination, as 0-100 and the Vital tier it falls in.
export function importance(scores, model = IMPORTANCE_MODEL) {
  if (!model) return null;
  const x = model.parts.reduce((sum, id, i) => sum + model.weights[i] * expected(scores[id]), model.intercept);
  const value = Math.max(0, Math.min(100, Math.round(100 * (x - model.min) / (model.max - model.min))));
  const tier = model.tiers.find(t => x >= t.from) || model.tiers[model.tiers.length - 1];
  return { value, tier: tier.label, raw: Math.round(x * 1000) / 1000 };
}

export function readCustomAnswers(custom, data) {
  const a = data?.answers || {};
  const rows = custom.map((q, i) => {
    const p = a[`custom_${i}`]?.noul;
    if (!isP(p)) throw new Error(`no answer for "${q}"`);
    return { id: `custom_${i}`, pack: 'custom', text: q, p, index: i };
  });
  return { rows, usage: usage(data) };
}

export function validCustom(list) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length > MAX_CUSTOM) return null;
  const out = [];
  for (const q of list) {
    if (typeof q !== 'string' || !q.trim() || q.length > MAX_CUSTOM_CHARS) return null;
    out.push(q.trim());
  }
  return out;
}

export const validTitle = t => typeof t === 'string' && t.trim().length > 0 && t.length <= 255 && !/[#<>[\]{}|\x00-\x1f]/.test(t);


// The article as plain text, fetched by the server from Wikipedia itself, so
// the key only ever reads real Wikipedia articles. Returns null when there is
// no such article (or it isn't one: a talk page, a file, a disambiguation).
export async function fetchArticle(title, fetcher = fetch) {
  const u = new URL('https://en.wikipedia.org/w/api.php');
  const params = { action: 'query', prop: 'extracts|info|pageprops', explaintext: '1', exsectionformat: 'wiki', redirects: '1', titles: title, format: 'json', formatversion: '2', ppprop: 'disambiguation' };
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetcher(u.toString(), { headers: { 'User-Agent': UA, 'Api-User-Agent': UA }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw Object.assign(new Error(`Wikipedia HTTP ${r.status}`), { status: r.status });
  const p = (await r.json())?.query?.pages?.[0];
  if (!p || p.missing || p.invalid || p.ns !== 0 || p.pageprops?.disambiguation !== undefined || typeof p.extract !== 'string') return null;
  const text = p.extract.split(STOP)[0].trim();
  return { title: p.title, revid: p.lastrevid, text };
}

export const cacheKey = page => `https://wiki-odds.cache/${QUESTIONS_VERSION}/${MODEL}/${page.revid}`;

// ---------- every sentence ----------
// The second kind of reading: the same few yes/no questions about every
// sentence of the article, which code adds up ("about 93% of sentences are
// true"). The page and this file split the text with the same code
// (public/jev/demos/wiki/split.js); the API returns one row of odds per
// sentence and a short hash, and the page lines them up with its own copy.
export const SENTENCES_VERSION = 'ws-2';
// Only full sentences get questions (isFull in split.js). ws-2 dropped "Is
// this sentence worth telling a friend about?" (Rhys, 2026-12-05). Probing
// before that: "Would a general reader find this sentence boring?" said yes
// to 90% of sentences and no to none, so there is no boring question.
export const SENTENCE_QUESTIONS = [
  ['true', 'Is this sentence true?',
    'What it says is accurate.',
    'It says something false or misleading.'],
  ['disputed', 'Would informed people dispute what this sentence says?',
    'Experts or the public argue about this claim.',
    'Nobody seriously disputes it, like a date or a well-documented event.'],
  ['evidence', 'Does this sentence give specific evidence for what it says?',
    'It gives a number, a date, a measurement, a study or a named source.',
    'It makes a general statement without specifics.'],
  ['opinion', 'Does this sentence state an opinion or a judgment rather than a fact?',
    'It praises, criticizes or evaluates.',
    'It reports something that could be checked.'],
];
// Tokens run about 4.3 characters of request JSON; 3.8 keeps a margin under
// Jev 1.14's 64k tokens a request.
const CHARS_PER_TOKEN = 3.8;
const TOKENS_PER_REQUEST = 50000;
const sentenceQuestion = (q, heading, text) => `${q}\n\nThe sentence, from the "${heading}" section of \`article\`:\n"${text}"`;

// The article's sentences, cut into requests that fit. Each request's state is
// just the sections its sentences come from, fragments included, so every
// question has the text around it; only full sentences get questions.
// Returns { split, requests: [{ body, from, to, tokens }] }, from/to indexing
// split.sentences. `about` names the source in the state; Tru (/api/jev/tru)
// passes its own for any web page.
export function sentenceRequests(page, about = { wiki: 'Wikipedia', title: page.title }) {
  const split = splitArticle(page.text);
  const { sections, sentences } = split;
  const chunks = [];
  let chunk = null;
  sentences.forEach((s, i) => {
    const heading = sections[s.section];
    const questions = {};
    if (s.full) for (const [id, q, yes, no] of SENTENCE_QUESTIONS) {
      questions[`s${i}.${id}`] = { type: 'noul', instructions: sentenceQuestion(q, heading, s.text), criteria: { true: yes, false: no } };
    }
    // Its questions, plus itself in the state.
    const cost = (JSON.stringify(questions).length + s.text.length + 2) / CHARS_PER_TOKEN;
    if (chunk && chunk.tokens + cost > TOKENS_PER_REQUEST) { chunks.push(chunk); chunk = null; }
    chunk ||= { from: i, to: i, tokens: (200 + page.title.length) / CHARS_PER_TOKEN, parts: [], questions: {} };
    let part = chunk.parts[chunk.parts.length - 1];
    if (!part || part.section !== s.section) {
      chunk.parts.push(part = { section: s.section, heading, paragraphs: [] });
      chunk.tokens += (heading.length + 30) / CHARS_PER_TOKEN;
    }
    if (part.lastParagraph !== s.paragraph) { part.paragraphs.push([]); part.lastParagraph = s.paragraph; }
    part.paragraphs[part.paragraphs.length - 1].push(s.text);
    Object.assign(chunk.questions, questions);
    chunk.to = i + 1; chunk.tokens += cost;
  });
  if (chunk) chunks.push(chunk);
  return {
    split,
    requests: chunks.map(c => ({
      from: c.from, to: c.to, tokens: Math.round(c.tokens),
      body: {
        model: MODEL,
        state: { article: { ...about, sections: c.parts.map(p => ({ heading: p.heading, text: p.paragraphs.map(x => x.join(' ')).join('\n\n') })) } },
        questions: c.questions,
      },
    })),
  };
}

// What to reserve against the shared budget before asking: the estimate,
// priced, with a fifth more for the estimate being low.
export const sentenceReservation = requests => Math.ceil(requests.reduce((n, r) => n + r.tokens, 0) * PRICE_PER_MTOK * 1.2);

// One answer per sentence per question, as whole percents. Any missing
// answer is an error, never a "no".
export function readSentenceAnswers(page, split, requests, datas) {
  const p = [];
  let tokens = 0;
  requests.forEach((r, k) => {
    const a = datas[k]?.answers || {};
    tokens += datas[k]?.usage?.input_tokens || 0;
    for (let i = r.from; i < r.to; i++) {
      if (!split.sentences[i].full) continue;
      p.push(SENTENCE_QUESTIONS.map(([id]) => {
        const v = a[`s${i}.${id}`]?.noul;
        if (!isP(v)) throw new Error(`no answer for sentence ${i}, ${id}`);
        return Math.round(v * 100);
      }));
    }
  });
  return {
    title: page.title, revid: page.revid, version: SENTENCES_VERSION,
    questions: SENTENCE_QUESTIONS.map(([id]) => id),
    h: split.sentences.filter(s => s.full).map(s => s.h), p, truncated: split.truncated,
    calls: requests.length, usage: { tokens, cost: tokens * PRICE_PER_MTOK / 1e6 },
  };
}

export const sentenceCacheKey = page => `https://wiki-odds.cache/${SENTENCES_VERSION}/${MODEL}/${page.revid}`;

// ---------- follow the source ----------
// "Is this sentence true?" asks Jev to fact-check from memory, which it can't
// do for a 2025 statistic. Instead, follow the sentence's footnote: the server
// finds the citation in Wikipedia's own HTML (never a URL from the browser),
// fetches the cited page (or its archive.org copy) and asks one Choice, as in
// TypeSafe's citation-check cookbook: does the source support the sentence,
// contradict it, or say nothing about it?
export const SOURCE_VERSION = 'src-2'; // src-2: reads PDFs
export const SOURCE_QUESTION = {
  type: 'choice',
  instructions: 'How does `source.text` relate to `claim.sentence`?',
  criteria: {
    supports: 'The source states what the sentence says, or directly implies it is true, including any numbers and dates.',
    contradicts: 'The source states the opposite of the sentence or implies it is false, such as a different number or date.',
    says_nothing: 'The source does not address what the sentence says, either way.',
  },
};
export const MAX_SOURCES = 2;
const SOURCE_CHARS = 60000; // about 14k tokens: inside Jev's 32k a question with room to spare

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const PROSE_SKIP_TAGS = new Set(['table', 'style', 'script', 'figure', 'figcaption', 'math', 'sup', 'noscript', 'svg', 'link']);
const PROSE_SKIP_CLASS = /\b(hatnote|navbox|reflist|mw-references-wrap|mw-references|infobox|sidebar|metadata|ambox|shortdescription|mw-editsection|gallery)\b/;
const BLOCK = new Set(['p', 'li', 'dd', 'dt', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'div', 'section', 'caption', 'ul', 'ol', 'dl', 'br']);
// A tag (quoted attribute values may contain ">"), a comment, text, or a stray "<".
const TAG = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+))?)*)\s*(\/?)>|<!--[\s\S]*?-->|([^<]+)|</g;
const attr = (attrs, name) => { const m = attrs.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>"']+))`, 'i')); return m ? (m[1] ?? m[2] ?? m[3]) : null; };
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', minus: '−', times: '×' };
export const decodeEntities = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e.toLowerCase()] ?? m);

// The article's prose as one string (paragraphs end in "\n"), with where each
// footnote marker sits in it. Tables, captions and footnote text are left out,
// as in the plain text the sentences come from.
export function articleProse(html) {
  let text = '';
  const refs = [], stack = [];
  const skipping = () => stack.some(e => e.skip);
  const add = piece => {
    const t = piece.replace(/\s+/g, ' ');
    text += (text === '' || /[ \n]$/.test(text)) ? t.replace(/^ /, '') : t;
  };
  const brk = () => { if (text && !text.endsWith('\n')) text = text.replace(/ $/, '') + '\n'; };
  for (const m of html.matchAll(TAG)) {
    if (m[5] !== undefined) { if (!skipping()) add(decodeEntities(m[5])); continue; }
    if (m[0] === '<') { if (!skipping()) add('<'); continue; }
    if (!m[2]) continue; // comment
    const name = m[2].toLowerCase(), closing = m[1] === '/', attrs = m[3] || '';
    if (closing) {
      const i = stack.map(e => e.name).lastIndexOf(name);
      if (i >= 0) stack.length = i;
      if (BLOCK.has(name) && !skipping()) brk();
      continue;
    }
    if (name === 'a' && stack.some(e => e.ref)) {
      const id = (attr(attrs, 'href') || '').split('#')[1];
      if (id?.startsWith('cite_note')) refs.push({ at: text.replace(/ $/, '').length, id });
    }
    if (name === 'br') { if (!skipping()) brk(); continue; }
    if (m[4] || VOID.has(name)) continue;
    const cls = attr(attrs, 'class') || '';
    const ref = name === 'sup' && /\bmw-ref\b/.test(cls) && !skipping();
    stack.push({ name, ref, skip: PROSE_SKIP_TAGS.has(name) || PROSE_SKIP_CLASS.test(cls) });
  }
  return { text, refs };
}

// Where a sentence sits in the prose, by its text.
export function locateSentence(prose, sentence) {
  const needle = normalize(sentence);
  let start = prose.text.indexOf(needle), len = needle.length;
  if (start < 0) { start = prose.text.indexOf(needle.slice(0, 60)); len = needle.length; }
  if (start < 0) return null;
  const end = Math.min(start + len, prose.text.length);
  const paraStart = prose.text.lastIndexOf('\n', start) + 1;
  let paraEnd = prose.text.indexOf('\n', end); if (paraEnd < 0) paraEnd = prose.text.length;
  return { start, end, paraStart, paraEnd, paragraph: prose.text.slice(paraStart, paraEnd) };
}

// The footnotes that back a sentence, by Wikipedia's convention: any inside
// it, then the first group at or after its end in the same paragraph (a
// footnote at the end of a paragraph covers the sentences before it).
export function citesFor(prose, loc) {
  const inside = prose.refs.filter(r => r.at > loc.start && r.at < loc.end);
  const after = prose.refs.filter(r => r.at >= loc.end && r.at <= loc.paraEnd);
  const first = after.length ? after.filter(r => r.at === after[0].at) : [];
  return [...new Set([...inside, ...first].map(r => r.id))].slice(0, 3);
}

const ARCHIVE = /^https?:\/\/(web\.archive\.org|archive\.(today|is|ph|org)|webcitation\.org)\//i;
// A reference's number, a short label, and its links: the original and any archived copy.
export function referenceLinks(html, id) {
  const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = html.match(new RegExp(`<li\\b[^>]*\\bid="${esc}"[^>]*>([\\s\\S]*?)</li>`));
  if (!m) return { id, n: null, label: '', original: null, archive: null };
  const n = Number(html.slice(m.index, m.index + 300).match(/data-mw-footnote-number="(\d+)"/)?.[1]) || null;
  const at = m[1].search(/class="mw-reference-text/);
  const body = (at >= 0 ? m[1].slice(m[1].indexOf('>', at) + 1) : m[1]).replace(/<style\b[\s\S]*?<\/style>/gi, '');
  const label = normalize(decodeEntities(body.replace(TAG, (t, c, name, a, sc, txt) => txt ?? (/^(br|li|p|div)$/i.test(name || '') ? ' ' : '')))).slice(0, 200);
  const links = [];
  for (const t of m[1].matchAll(/<a\b((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+))?)*)\s*>/g)) {
    if (!/mw:ExtLink/.test(attr(t[1], 'rel') || '')) continue;
    let href = decodeEntities(attr(t[1], 'href') || '');
    if (href.startsWith('//')) href = `https:${href}`;
    if (/^https?:\/\//i.test(href)) links.push(href);
  }
  return { id, n, label, original: links.find(u => !ARCHIVE.test(u)) || null, archive: links.find(u => ARCHIVE.test(u)) || null };
}

export async function fetchParsoid(title, fetcher = fetch) {
  const r = await fetcher(`https://en.wikipedia.org/api/rest_v1/page/html/${encodeURIComponent(title.replace(/ /g, '_'))}?redirect=true`, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Object.assign(new Error(`Wikipedia HTTP ${r.status}`), { status: r.status });
  return r.text();
}

// A web page as plain text: the <article> or <main> if it has one.
export function htmlToText(html) {
  const title = normalize(decodeEntities(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '')).slice(0, 200);
  let h = html.replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|iframe|template)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  const pick = tag => { const all = [...h.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'gi'))].map(x => x[1]); return all.sort((a, b) => b.length - a.length)[0]; };
  const toText = x => decodeEntities(x.replace(/<\/?(p|div|li|h[1-6]|br|tr|section|blockquote|dd|dt)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  let text = toText(h);
  for (const tag of ['article', 'main']) { const part = pick(tag); if (part) { const t = toText(part); if (t.length > 800) { text = t; break; } } }
  return { title, text };
}

const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|\[)/i;
const MAX_PDF = 25e6;
const MAX_SOURCE_TEXT = 2e6;
const LANDING_TEXT = 4000; // a page this short that links a PDF is probably a landing page

// The site a host belongs to: who.int for iris.who.int, bbc.co.uk for www.bbc.co.uk.
const SECOND_LEVEL = new Set(['co', 'com', 'ac', 'gov', 'org', 'net', 'edu', 'or', 'ne', 'go', 'gob', 'nic']);
const siteOf = host => { const p = host.toLowerCase().split('.'); const cc = p.length >= 3 && p[p.length - 1].length === 2 && SECOND_LEVEL.has(p[p.length - 2]); return p.slice(cc ? -3 : -2).join('.'); };

// A landing page's link to the document itself: a same-site link to a .pdf,
// or one whose text says download, full text or PDF.
export function documentLink(html, pageUrl) {
  const base = new URL(pageUrl);
  for (const m of html.matchAll(/<a\b((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+))?)*)\s*>([\s\S]{0,300}?)<\/a>/gi)) {
    const href = attr(m[1], 'href');
    if (!href || /^(#|javascript:|mailto:)/i.test(href)) continue;
    let u;
    try { u = new URL(decodeEntities(href), base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || siteOf(u.hostname) !== siteOf(base.hostname)) continue;
    const text = normalize(decodeEntities(m[2].replace(/<[^>]+>/g, ' ')));
    if (/\.pdf$/i.test(u.pathname) || /\b(download|full[- ]?text|pdf|full report|read the report)\b/i.test(text)) return u.toString();
  }
  return null;
}

// A PDF as text, by Workers AI's document conversion (env.AI.toMarkdown).
async function pdfText(r, url, toMarkdown) {
  if (!toMarkdown) { await r.body?.cancel().catch(() => {}); return { ok: false, url, reason: 'it is a PDF' }; }
  if (Number(r.headers.get('Content-Length')) > MAX_PDF) { await r.body?.cancel().catch(() => {}); return { ok: false, url, reason: 'the PDF is too large' }; }
  const buf = await r.arrayBuffer();
  if (buf.byteLength > MAX_PDF) return { ok: false, url, reason: 'the PDF is too large' };
  let out;
  try { out = await toMarkdown({ name: 'source.pdf', blob: new Blob([buf], { type: 'application/pdf' }) }); }
  catch { return { ok: false, url, reason: 'the PDF could not be converted' }; }
  out = Array.isArray(out) ? out[0] : out;
  if (!out || out.format === 'error' || typeof out.data !== 'string') return { ok: false, url, reason: 'the PDF could not be converted' };
  const text = out.data.split('\n').map(l => l.replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n').slice(0, MAX_SOURCE_TEXT);
  if (text.length < 400) return { ok: false, url, reason: 'the PDF has almost no text (a scan)' };
  const title = normalize(text.split('\n')[0]).slice(0, 200);
  return { ok: true, url: r.url || url, title, text, pdf: true };
}

async function get(u, fetcher, ms) {
  return fetcher(u, { headers: { 'User-Agent': `${UA} source check`, Accept: 'text/html,application/pdf;q=0.9,text/plain;q=0.9,*/*;q=0.1' }, redirect: 'follow', signal: AbortSignal.timeout(ms) });
}
const isPdfResponse = (r, u) => /application\/pdf/i.test(r.headers.get('Content-Type') || '') || (/octet-stream/i.test(r.headers.get('Content-Type') || '') && /\.pdf$/i.test(new URL(r.url || u).pathname));

// Fetch a cited page as text. Only http(s) on public hosts: HTML, plain text,
// or a PDF (converted by `toMarkdown`, when given). A short landing page that
// links its document also gets the document's text. Returns
// { ok, url, title, text, pdf?, document? } or { ok: false, reason }.
export async function fetchSource(url, fetcher = fetch, { toMarkdown = null } = {}) {
  let u;
  try { u = new URL(url); } catch { return { ok: false, url, reason: 'not a web address' }; }
  if (!/^https?:$/.test(u.protocol) || PRIVATE_HOST.test(u.hostname)) return { ok: false, url, reason: 'not a public web page' };
  let r;
  try { r = await get(u.toString(), fetcher, 12000); }
  catch { return { ok: false, url, reason: 'the site did not answer in time' }; }
  if (!r.ok) { await r.body?.cancel().catch(() => {}); return { ok: false, url, reason: r.status === 403 || r.status === 401 ? 'the site blocks automated readers' : `the site answered HTTP ${r.status}` }; }
  const type = r.headers.get('Content-Type') || '';
  if (isPdfResponse(r, url)) {
    try { return await pdfText(r, url, toMarkdown); } catch { return { ok: false, url, reason: 'the PDF could not be downloaded in time' }; }
  }
  if (!/text\/html|text\/plain|application\/xhtml/i.test(type)) { await r.body?.cancel().catch(() => {}); return { ok: false, url, reason: 'it is not a web page' }; }
  if (Number(r.headers.get('Content-Length')) > 5e6) { await r.body?.cancel().catch(() => {}); return { ok: false, url, reason: 'the page is too large' }; }
  const raw = (await r.text()).slice(0, 5e6);
  const { title, text } = /text\/plain/i.test(type) ? { title: '', text: raw } : htmlToText(raw);
  // A landing page (WHO, journals, agencies): read the document it links.
  if (toMarkdown && text.length < LANDING_TEXT && !/text\/plain/i.test(type)) {
    const doc = documentLink(raw, r.url || url);
    if (doc) {
      try {
        const d = await get(doc, fetcher, 15000);
        if (d.ok && isPdfResponse(d, doc)) {
          const pdf = await pdfText(d, doc, toMarkdown);
          if (pdf.ok) return { ok: true, url: r.url || url, title: title || pdf.title, text: `${text}\n\n[The document this page links to, ${pdf.url}:]\n${pdf.text}`, pdf: true, document: pdf.url };
        } else await d.body?.cancel().catch(() => {});
      } catch {}
    }
  }
  if (text.length < 400) return { ok: false, url, reason: 'there was almost no text (a paywall or an app page)' };
  return { ok: true, url: r.url || url, title, text };
}

const STOPWORDS = new Set('the and that with from this have were been their they which also into than then there these those when where while about after before other some such more most many much only over under between during through would could should said says will what your about'.split(' '));
const terms = s => {
  const words = s.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'.-]*/gu) || [];
  return words.map(w => w.replace(/[.,]+$/, '').replace(/(?<=\d),(?=\d)/g, '')).filter(w => /\d/.test(w) || (w.length >= 4 && !STOPWORDS.has(w)));
};
// Overlap with the sentence; numbers count triple.
const overlap = (t, want) => { const have = new Set(terms(t)); let n = 0; for (const w of want) if (have.has(w)) n += /\d/.test(w) ? 3 : 1; return n; };

// A long source cut down to the windows that share the most words with the
// sentence, in their original order, so Jev reads the part that matters.
export function sourcePassages(text, sentence, max = SOURCE_CHARS) {
  if (text.length <= max) return text;
  const want = [...new Set(terms(sentence))];
  const size = 1500, wins = [];
  for (let i = 0; i < text.length; i += size) wins.push({ i, t: text.slice(i, i + size) });
  const keep = wins.map(w => ({ ...w, score: overlap(w.t, want) })).sort((a, b) => b.score - a.score || a.i - b.i).slice(0, Math.floor(max / size));
  return keep.sort((a, b) => a.i - b.i).map(w => w.t).join('\n[…]\n');
}

// The source sentence that shares the most words with the claim, shown so a
// reader can check the verdict for themselves. Short, and labelled as a word match.
export function closestWording(text, sentence) {
  const want = [...new Set(terms(sentence))];
  let best = null, score = 0;
  for (const s of text.split(/(?<=[.!?])\s+|\n/)) {
    if (s.length < 30) continue;
    const n = overlap(s, want);
    if (n > score) { score = n; best = s; }
  }
  if (!best || score < 2) return null;
  return best.length > 220 ? best.slice(0, 217) + '…' : best;
}

export function sourceRequest(claim, src) {
  return {
    model: MODEL,
    state: {
      claim: { article: `${claim.title} (Wikipedia)`, paragraph: claim.paragraph, sentence: claim.sentence },
      source: { url: src.url, title: src.title, text: sourcePassages(src.text, claim.sentence) },
    },
    questions: { relation: SOURCE_QUESTION },
  };
}

export function readSourceAnswer(data) {
  const probs = data?.answers?.relation?.probabilities;
  const keys = Object.keys(SOURCE_QUESTION.criteria);
  if (!probs || !keys.every(k => isP(probs[k]))) throw new Error('no answer about the source');
  const ranked = keys.map(k => [k, probs[k]]).sort((a, b) => b[1] - a[1]);
  return { verdict: ranked[0][0], p: Math.round(ranked[0][1] * 100), probs: Object.fromEntries(keys.map(k => [k, Math.round(probs[k] * 100)])), tokens: data?.usage?.input_tokens || 0 };
}

export const validSentence = s => typeof s === 'string' && s.length >= 20 && s.length <= 1000 && isFull(normalize(s));
export const sourceCacheKey = (page, sentence) => `https://wiki-odds.cache/${SOURCE_VERSION}/${MODEL}/${page.revid}/${hash(sentence)}`;

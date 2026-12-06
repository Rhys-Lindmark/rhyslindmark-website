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

export const MODEL = 'jev-1.14.0';
export const ENDPOINT = 'https://api.typesafe.ai/v1/systemone';
export const PRICE_PER_MTOK = 0.042; // input only; output is free
// Bump when any question's wording changes, so cached answers aren't reused.
export const QUESTIONS_VERSION = 'wq-2';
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
    ['controversy', 'Has {t} caused a public controversy?',
      'It made the news because people publicly fought over it, protested it or condemned it.',
      'It has never made the news for a public fight. A debate among scholars or scientists does not count.'],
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
  return { kind: kinds[0][0], kinds, rows, usage: usage(data) };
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

const STOP = /\n==+ ?(See also|References|Notes|External links|Further reading|Citations|Sources|Bibliography|Footnotes|Works cited|Notes and references) ?==+/i;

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

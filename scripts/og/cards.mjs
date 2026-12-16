// Data cards: pages whose link card should show their key numbers, built from
// the same data the page shows, so a card is current as of the last deploy.
// Every other page gets a generic card from its <title> and description (build.mjs).
// To give a new page a data card, add a function here that returns { path: card }.
import { readFileSync } from 'node:fs';

const pct = (x) => `${Math.round(x * 100)}%`;
const n = (x) => x.toLocaleString('en-US');

// Open AEO (/aeo): home and one card per category, from public/aeo/data/results.json.
export function aeoCards(root) {
	const data = JSON.parse(readFileSync(`${root}/public/aeo/data/results.json`, 'utf8'));
	const models = data.models.length;
	const cards = {
		'/aeo': {
			type: 'numbers',
			mark: 'ai.rhyslindmark.com/aeo',
			title: 'What does AI recommend?',
			stats: [
				{ value: n(data.totals.categories), label: 'categories' },
				{ value: n(models), label: 'AI models' },
				{ value: n(data.totals.answers), label: 'answers' },
			],
			alt: `What does AI recommend? ${data.totals.categories} product categories, ${models} AI models, ${n(data.totals.answers)} answers.`,
		},
	};
	for (const c of data.categories) {
		const top = c.products.slice(0, 3);
		if (!top.length) continue;
		// "Which AI code sandbox gets recommended for AI agents?" → "Which code sandbox does AI recommend?"
		const title = c.headline
			.replace(/ gets recommended\b/, ' does AI recommend')
			.replace(/^Which AI /, 'Which ')
			.replace(/ for (AI agents|software teams|a new app)\?$/, '?');
		// A lead under 5 points is a close race: the top two share the winner styling.
		const close = top.length > 1 && top[0].score - top[1].score < 0.05;
		cards[`/aeo/c/${c.slug}`] = {
			type: 'ranked',
			mark: 'ai.rhyslindmark.com/aeo',
			sub: `${close ? 'Close race · ' : ''}AI recommendation score · ${c.models} models, ${c.valid} answers`,
			lead: close ? 2 : 1,
			title,
			rows: top.map((p) => ({ label: p.name, value: p.score, display: pct(p.score) })),
			alt: `${title} ${top.map((p) => `${p.name} ${pct(p.score)}`).join(', ')}.`,
			pageTitle: `${title} ${top.map((p) => `${p.name} ${pct(p.score)}`).join(' · ')}`,
			description: `We asked ${c.models} AI models which ${c.category} to pick (${c.valid} answers). ${top[0].name} leads with a ${pct(top[0].score)} recommendation score. Every answer is open.`,
		};
	}
	return cards;
}

// OSS bot (/oss-bot, a mounted Worker): PR counts from its live prs.json.
export async function ossBotCards() {
	const res = await fetch('https://ai.rhyslindmark.com/oss-bot/prs.json', { signal: AbortSignal.timeout(15000) });
	if (!res.ok) throw new Error(`oss-bot prs.json: ${res.status}`);
	const { prs } = await res.json();
	const merged = prs.filter((p) => p.status === 'merged').length;
	const repos = new Set(prs.map((p) => p.repo)).size;
	const stats = [
		{ value: n(prs.length), label: prs.length === 1 ? 'PR opened' : 'PRs opened' },
		{ value: n(merged), label: 'merged' },
	];
	if (repos > 1) stats.push({ value: n(repos), label: 'repos' });
	return {
		'/oss-bot': {
			type: 'numbers',
			mark: 'ai.rhyslindmark.com/oss-bot',
			title: 'An AI agent fixing open-source bugs',
			stats,
			alt: `An AI agent fixing open-source bugs: ${prs.length} PRs opened, ${merged} merged${repos > 1 ? `, across ${repos} repos` : ''}.`,
		},
	};
}

// Main-site pages whose <title> alone makes a thin card.
export function siteCards(root) {
	const aiIndex = readFileSync(`${root}/src/pages/ai/index.astro`, 'utf8');
	const projects = (aiIndex.match(/url: 'https:\/\/ai\.rhyslindmark\.com\//g) || []).length;
	return {
		'/': {
			type: 'generic',
			mark: 'rhyslindmark.com',
			title: 'Rhys Lindmark',
			subtitle: 'Founder type who likes captaining teams at the frontier. Mapping and helping technical ecosystems.',
			alt: 'Rhys Lindmark: founder type mapping and helping technical ecosystems.',
		},
		'/ai': {
			type: 'numbers',
			mark: 'ai.rhyslindmark.com',
			title: 'AI projects by Rhys Lindmark',
			stats: [{ value: n(projects), label: 'open projects' }],
			foot: 'Open AEO · OSS bot · Auto DevRel · Python in 2026',
			alt: `AI projects by Rhys Lindmark: ${projects} open projects, including Open AEO, the OSS bot and Auto DevRel.`,
		},
		'/work-with-me': {
			type: 'numbers',
			mark: 'rhyslindmark.com/work-with-me',
			title: 'Work with me: ecosystems at the AI frontier',
			stats: [{ value: '4x', label: 'founder' }, { value: '25+', label: 'hires' }, { value: '10k+', label: 'community members' }],
			alt: 'Work with Rhys Lindmark: 4x founder, 25+ hires, 10,000+ community members reached.',
		},
	};
}

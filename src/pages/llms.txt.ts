// /llms.txt : what's on ai.rhyslindmark.com, for agents. Built from the
// Auto DevRel experiments list (public/auto-devrel/experiments.json).
import data from '../../public/auto-devrel/experiments.json';

export function GET() {
	const live = data.experiments.filter((e) => e.status === 'live');
	const lines = [
		'# ai.rhyslindmark.com',
		'',
		'> Small tools and reference pages for coding agents and the developers who run them, by Rhys Lindmark. Every page has a markdown twin at /<slug>.md.',
		'',
		'## For agents',
		'',
		...live.map((e) => `- [${e.title}](${e.md}): ${e.hypothesis.split('. ')[0]}.`),
		'',
		'## About',
		'',
		'- [Auto DevRel](https://ai.rhyslindmark.com/auto-devrel.md): what this site is testing and its live traffic numbers',
		'- [All projects](https://ai.rhyslindmark.com/)',
		'',
	];
	return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

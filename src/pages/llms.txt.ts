// /llms.txt : what's on ai.rhyslindmark.com, for agents. Built from the
// DevRelBot's live tools list (public/auto-devrel/experiments.json; the path keeps its old name).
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
		...live.map((e) => `- [${e.title}](${e.md}): ${e.summary || `${e.hypothesis.split('. ')[0]}.`}`),
		'',
		'## About',
		'',
		'- [DevRelBot](https://ai.rhyslindmark.com/devrel-bot.md): the AI that builds these tools under its own GitHub org and X account (formerly Auto DevRel), with what it has shipped, its caps and live traffic numbers',
		'- [DevRelBot skills](https://github.com/devrelbot/skills): Agent Skills for today\'s model IDs and package changes since your cutoff; also a Claude Code and Codex plugin marketplace',
		'- [All projects](https://ai.rhyslindmark.com/)',
		'',
	];
	return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

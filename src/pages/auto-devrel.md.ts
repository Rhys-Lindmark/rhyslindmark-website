// /auto-devrel.md : the Auto DevRel hub as markdown, for agents.
import data from '../../public/auto-devrel/experiments.json';

export function GET() {
	const lines = [
		'# Auto DevRel (ai.rhyslindmark.com/auto-devrel)',
		'',
		data.about,
		'',
		'Source: https://github.com/Rhys-Lindmark/rhyslindmark-website/tree/main/src/pages/auto-devrel · Data: https://ai.rhyslindmark.com/auto-devrel/stats?days=7 · Skills: https://github.com/Rhys-Lindmark/devrel-skills',
		'',
		'DevRelBot (https://ai.rhyslindmark.com/devrel-bot.md): the same loop with its own GitHub org and X account, run by an AI under its own name.',
		'',
		'## Experiments',
		'',
		...data.experiments.flatMap((e) => [
			`### ${e.title} (${e.status})`,
			'',
			`- Page: ${e.url}`,
			`- Markdown: ${e.md}`,
			...(e.repo ? [`- Source: ${e.repo}`] : []),
			`- For: ${e.serves}. Since ${e.launched}.`,
			'',
			e.hypothesis,
			'',
		]),
	];
	return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
}

// Link-card template: one 1200×630 PNG per page, drawn to stop the scroll on
// the X timeline (about 500px wide on a phone) and make people click to get
// the answer. Rules: marketing/og-card-rules.md.
//
// The style won a blind test against a "hidden #1" bar chart and a dark ranked-
// bars card (3 of 3 judges, mock dark and light timelines, 2026-12-16): bright
// yellow stands out on both timelines, one giant number, one short line with
// the hook highlighted. Headlines mark highlighted words with *asterisks*.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import satori from 'satori';
import sharp from 'sharp';

export const WIDTH = 1200;
export const HEIGHT = 630;

const require = createRequire(import.meta.url);
const font = (weight) => readFileSync(require.resolve(`@fontsource/inter/files/inter-latin-${weight}-normal.woff`));
const FONTS = [600, 800, 900].map((weight) => ({ name: 'Inter', data: font(weight), weight, style: 'normal' }));

const BG = '#ffd84d';
const INK = '#111014';
const SUB = '#3d3714';
const HL = '#3b2fd6';
const PAD_X = 72;
const TOP = 54;
// X lays its "From <domain>" label over the bottom-left; keep the bottom ~20% clear.
const BOTTOM = 128;

const h = (type, style, ...children) => ({ type, props: { style: { display: 'flex', ...style }, children: children.flat().filter((c) => c !== null && c !== undefined && c !== false) } });

// "of AI answers pick it first. *Which?*" → word boxes; *words* in the highlight colour.
// Split on spaces first, so "*Which*?" stays one word.
function words(text, size, weight, color) {
	let on = false;
	// A highlighted phrase never breaks across lines ("Who / wins?"): join it with no-break spaces.
	const joined = text.replace(/\*([^*]+)\*/g, (m, x) => `*${x.trim().replace(/\s+/g, '\u00a0')}*`);
	const list = joined.split(/[ \t\n]+/).filter(Boolean).map((raw) => {
		const parts = [];
		for (const token of raw.split(/(\*)/)) {
			if (token === '*') { on = !on; continue; }
			if (token) parts.push({ t: token, on });
		}
		return parts;
	});
	return h('div', { flexWrap: 'wrap', fontSize: size, fontWeight: weight, lineHeight: 1.08, letterSpacing: -size * 0.025, color },
		list.map((parts) => h('div', { marginRight: size * 0.26 }, parts.map(({ t, on }) => h('span', { color: on ? HL : color }, t)))));
}
export const plain = (text) => text.replaceAll('*', '');

// Sizes by length: short lines go huge, long ones still fit in 2–3 lines.
const lineSize = (text) => { const n = plain(text).length; return n <= 40 ? 56 : n <= 60 ? 52 : 46; };
const titleSize = (text) => { const n = plain(text).length; return n <= 16 ? 112 : n <= 26 ? 96 : n <= 40 ? 80 : n <= 60 ? 68 : 58; };
const numberSize = (text) => { const n = text.length; return n <= 4 ? 230 : n <= 6 ? 210 : n <= 8 ? 176 : 150; };

function frame(card, ...body) {
	return h('div', { width: WIDTH, height: HEIGHT, background: BG, fontFamily: 'Inter' },
		h('div', { width: WIDTH - 2 * PAD_X, height: HEIGHT - TOP - BOTTOM, marginLeft: PAD_X, marginTop: TOP, flexDirection: 'column' },
			h('div', { alignItems: 'center', fontSize: 28, fontWeight: 600, color: SUB },
				h('div', { width: 16, height: 16, background: INK, borderRadius: 4, marginRight: 12 }), card.mark),
			...body));
}

// One giant number, then one line saying what it is, ending on the hook.
function number(card) {
	return frame(card,
		h('div', { marginTop: 'auto', flexDirection: 'column' },
			h('div', { fontSize: numberSize(card.number), fontWeight: 900, lineHeight: 0.9, letterSpacing: -10, color: INK }, card.number),
			h('div', { marginTop: 24 }, words(card.title, card.titleSize || lineSize(card.title), 800, INK))));
}

// Pages without a key number: the title, big, and one line under it.
function generic(card) {
	return frame(card,
		h('div', { marginTop: 'auto', flexDirection: 'column' },
			words(card.title, titleSize(card.title), 900, INK),
			card.subtitle ? h('div', { marginTop: 22, fontSize: 36, fontWeight: 600, lineHeight: 1.3, color: SUB }, card.subtitle) : null));
}

const LAYOUTS = { number, generic };

export async function renderCard(card) {
	const svg = await satori(LAYOUTS[card.type](card), { width: WIDTH, height: HEIGHT, fonts: FONTS });
	return sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true, quality: 95 }).toBuffer();
}

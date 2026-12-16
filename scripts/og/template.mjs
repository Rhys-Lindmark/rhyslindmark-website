// Link-card template: one 1200×630 PNG per page, drawn to stop the scroll on
// the X timeline (about 500px wide on a phone) and make people click to get
// the answer. Rules: marketing/og-card-rules.md.
//
// In the site's look: white, near-black serif, X's domain not repeated, a small
// "Rhys" badge bottom-right, one soft watercolor blot top-right (wash.mjs,
// seeded by the page path) and one accent: a yellow block behind the big number
// on stat cards. Titles stay plain. Picked over a version with yellow labels on
// every title and one with the blot behind the badge (2 of 2 blind judges, mock
// X light and dark timelines at 500px and 250px, 2026-12-16). Headlines mark the
// hook words with *asterisks*, set bold. Serif: Source Serif 4, the closest open
// font to the site's Iowan Old Style.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import satori from 'satori';
import sharp from 'sharp';
import { washPNG } from './wash.mjs';

export const WIDTH = 1200;
export const HEIGHT = 630;

const require = createRequire(import.meta.url);
const inter = (weight) => readFileSync(require.resolve(`@fontsource/inter/files/inter-latin-${weight}-normal.woff`));
const serif = (weight) => readFileSync(require.resolve(`@fontsource/source-serif-4/files/source-serif-4-latin-${weight}-normal.woff`));
const FONTS = [
	{ name: 'Inter', data: inter(600), weight: 600, style: 'normal' },
	...[400, 600, 700].map((weight) => ({ name: 'Serif', data: serif(weight), weight, style: 'normal' })),
];

// Colours from ai.rhyslindmark.com's CSS, plus one accent: the old card yellow.
const INK = '#1a1a1a';
// Subtitles: a little darker than the site's muted #6b6b6b, for small sizes.
const MUTED_DARK = '#555555';
const ACCENT = '#ffd84d';
// A hairline frame so the white card keeps its edge on X light mode.
const BORDER = '#c2c2c2';
const BG = '#ffffff';
const PAD_X = 72;
const TOP = 54;
// X lays its "From <domain>" label over the bottom-left; keep the bottom ~20% clear.
const BOTTOM = 128;

const h = (type, style, ...children) => ({ type, props: { style: { display: 'flex', ...style }, children: children.flat().filter((c) => c !== null && c !== undefined && c !== false) } });

// "of AI answers pick it first. *Which?*" → word boxes; *words* get the accent.
// Split on spaces first, so "*Which*?" stays one word.
function words(text, size, weight, color) {
	let on = false;
	// A highlighted phrase never breaks across lines ("Who / wins?"): join it with no-break spaces.
	const joined = text.replace(/\*([^*]+)\*/g, (m, x) => `*${x.trim().replace(/\s+/g, ' ')}*`);
	const list = joined.split(/[ \t\n]+/).filter(Boolean).map((raw) => {
		const parts = [];
		for (const token of raw.split(/(\*)/)) {
			if (token === '*') { on = !on; continue; }
			if (token) parts.push({ t: token, on });
		}
		return parts;
	});
	return h('div', { flexWrap: 'wrap', fontFamily: 'Serif', fontSize: size, fontWeight: weight, lineHeight: 1.12, letterSpacing: -size * 0.015, color },
		list.map((parts) => h('div', { marginRight: size * 0.24 }, parts.map(({ t, on }) => h('span', on ? { fontWeight: 700 } : {}, t)))));
}
export const plain = (text) => text.replaceAll('*', '');

// Sizes by length: short lines go huge, long ones still fit in 2–3 lines.
const lineSize = (text) => { const n = plain(text).length; return n <= 40 ? 58 : n <= 60 ? 54 : 48; };
const titleSize = (text) => { const n = plain(text).length; return n <= 16 ? 116 : n <= 26 ? 100 : n <= 40 ? 84 : n <= 60 ? 70 : 60; };
const numberSize = (text) => { const n = text.length; return n <= 4 ? 236 : n <= 6 ? 216 : n <= 8 ? 180 : 154; };

// White card (X already shows the domain) with a small "Rhys" badge bottom-right,
// clear of X's "From <domain>" label bottom-left.
// A filled chip: the shape reads even where the letters are tiny (250px thumbnails).
function badge() {
	return h('div', { position: 'absolute', right: PAD_X - 6, bottom: 44, padding: '4px 16px 6px', borderRadius: 8, background: INK,
		fontFamily: 'Serif', fontSize: 38, fontWeight: 700, letterSpacing: -0.3, color: '#ffffff' }, 'Rhys');
}
function frame(card, ...body) {
	return h('div', { width: WIDTH, height: HEIGHT, background: BG, position: 'relative' },
		h('div', { width: WIDTH - 2 * PAD_X, height: HEIGHT - TOP - BOTTOM, marginLeft: PAD_X, marginTop: TOP, flexDirection: 'column' }, ...body),
		h('div', { position: 'absolute', left: 0, top: 0, width: WIDTH, height: HEIGHT, border: `6px solid ${BORDER}` }),
		badge());
}

// One giant number, then one line saying what it is, ending on the hook.
function number(card) {
	const num = h('div', { fontFamily: 'Serif', fontSize: numberSize(card.number), fontWeight: 700, lineHeight: 0.92, letterSpacing: -6, color: INK }, card.number);
	return frame(card,
		h('div', { marginTop: 'auto', flexDirection: 'column' },
			h('div', {}, h('div', { background: ACCENT, padding: '6px 26px 0', margin: '0 -26px' }, num)),
			h('div', { marginTop: 26 }, words(card.title, card.titleSize || lineSize(card.title), 600, INK))));
}

// Pages without a key number: the title, big, and one line under it.
function generic(card) {
	return frame(card,
		h('div', { marginTop: 'auto', flexDirection: 'column' },
			words(card.title, titleSize(card.title), 700, INK),
			card.subtitle ? h('div', { marginTop: 24, fontFamily: 'Inter', fontSize: 36, fontWeight: 600, lineHeight: 1.3, color: MUTED_DARK }, card.subtitle) : null));
}

const LAYOUTS = { number, generic };

// key seeds the watercolor blot (the page path), so each card's is a little different.
export async function renderCard(card, key = card.title) {
	const svg = await satori(LAYOUTS[card.type](card), { width: WIDTH, height: HEIGHT, fonts: FONTS });
	const page = await sharp(Buffer.from(svg)).png().toBuffer();
	// The card is white, so multiplying it over the wash shows the blot only in its empty space.
	const wash = await washPNG(key, { width: WIDTH, height: HEIGHT, where: 'corner' });
	return sharp(wash).composite([{ input: page, blend: 'multiply' }]).png({ compressionLevel: 9, palette: true, quality: 95, dither: 0.6 }).toBuffer();
}

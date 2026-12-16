// A soft watercolor blot for each link card, drawn procedurally (SVG turbulence
// and displacement, rendered by sharp/librsvg), seeded by the page path so every
// card gets a slightly different one. No image assets.
import sharp from 'sharp';

// Warm, muted pigments.
const PIGMENTS = ['#dea676', '#e4b96e', '#dc9a7e', '#d4ab80', '#e0ad7c'];

// FNV-1a: a stable 32-bit number from a string.
function hash(s) {
	let x = 2166136261;
	for (const c of s) { x ^= c.codePointAt(0); x = Math.imul(x, 16777619) >>> 0; }
	return x;
}
// Small deterministic random stream from a seed.
function rng(seed) {
	let a = seed || 1;
	return () => { a ^= a << 13; a ^= a >>> 17; a ^= a << 5; return ((a >>> 0) % 100000) / 100000; };
}

// Darker shade of a pigment, for the edge where watercolor pools as it dries.
const shade = (hex, f) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('');

// Drawn at half size (S = 0.5) and scaled up: a wash is soft anyway, and it is
// 4x cheaper. The filter only covers the blot's box.
const S = 0.5;
// where: 'corner' (top-right) or 'badge' (bottom-right, behind the wordmark).
export function washSVG(key, { width, height, where = 'corner', opacity = 0.5 }) {
	const seed = hash(key);
	const r = rng(seed);
	const color = PIGMENTS[seed % PIGMENTS.length];
	const w = width * S, h = height * S;
	// In the corner and bleeding off the edge, so it stays out of the text.
	const cx = (where === 'badge' ? width - 120 - r() * 40 : width - 95 - r() * 50) * S;
	const cy = (where === 'badge' ? height - 70 - r() * 20 : 60 + r() * 40) * S;
	const rx = (130 + r() * 40) * S, ry = (90 + r() * 30) * S, rot = Math.round(r() * 180);
	const s = seed % 1000;
	const m = 70 * S; // room for the displaced edge
	const box = `x="${cx - rx - m}" y="${cy - rx - m}" width="${2 * (rx + m)}" height="${2 * (rx + m)}"`;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
<defs><filter id="w" filterUnits="userSpaceOnUse" ${box} color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency="${0.02}" numOctaves="3" seed="${s}" result="n"/>
<feDisplacementMap in="SourceGraphic" in2="n" scale="${60}" xChannelSelector="R" yChannelSelector="G" result="d"/>
<feGaussianBlur in="d" stdDeviation="1.2" result="b"/>
<feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="${s + 7}" result="g"/>
<feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.1 0 0 0 0.05" result="ga"/>
<feComposite in="b" in2="ga" operator="in" result="body"/>
<feMorphology in="b" operator="erode" radius="3" result="e"/>
<feComposite in="b" in2="e" operator="out" result="ring"/>
<feFlood flood-color="${shade(color, 0.7)}" result="dark"/>
<feComposite in="dark" in2="ring" operator="in" result="edge0"/>
<feGaussianBlur in="edge0" stdDeviation="1.4" result="edge"/>
<feMerge><feMergeNode in="body"/><feMergeNode in="edge"/></feMerge>
</filter></defs>
<g filter="url(#w)" opacity="${opacity}">
<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${rot} ${cx} ${cy})" fill="${color}"/>
<ellipse cx="${cx + (r() - 0.5) * 110 * S}" cy="${cy + (r() - 0.5) * 60 * S}" rx="${rx * 0.5}" ry="${ry * 0.55}" fill="${color}"/>
</g></svg>`;
}

// White canvas with the blot at full card size, as a PNG buffer.
export function washPNG(key, opts) {
	return sharp(Buffer.from(washSVG(key, opts))).flatten({ background: '#ffffff' }).resize(opts.width, opts.height, { kernel: 'cubic' }).png().toBuffer();
}

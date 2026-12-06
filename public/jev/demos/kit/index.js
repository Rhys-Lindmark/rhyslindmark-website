// /jev/demos/: draw each demo's system.excalidraw as its card thumbnail.
import { loadSketch } from './sketch.js?v=sketch-1';
for (const host of document.querySelectorAll('[data-sketch]')) loadSketch(host, host.dataset.sketch).catch(() => host.remove());

import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import { chromium } from '@playwright/test';
import fs from 'node:fs';

// Review a render without watching it: 16 evenly spaced frames of the current public/take/ edit,
// tiled into out/contact.png. (Remotion's bundled ffmpeg lacks the fps/tile filters, so this
// renders stills with @remotion/renderer and tiles them in a browser page.)
// Usage: npm run contact
const serveUrl = await bundle({ entryPoint: 'remotion/index.ts' });
const composition = await selectComposition({ serveUrl, id: 'Demo' });
const n = composition.durationInFrames, frames = Array.from({ length: 16 }, (_, i) => Math.round((i + 0.5) * n / 16));
fs.mkdirSync('out/contact', { recursive: true });
for (const f of frames) await renderStill({ serveUrl, composition, frame: f, output: `out/contact/${f}.jpeg`, imageFormat: 'jpeg', scale: 0.33 });
const html = `<body style="margin:0;display:grid;grid-template-columns:repeat(4,1fr);gap:6px;background:#fff">${frames.map(f => `<figure style="margin:0;position:relative"><img style="width:100%" src="data:image/jpeg;base64,${fs.readFileSync(`out/contact/${f}.jpeg`).toString('base64')}"><figcaption style="position:absolute;top:4px;left:6px;font:bold 14px sans-serif;color:#fff;background:#000a;padding:1px 4px">${(f / composition.fps).toFixed(1)}s</figcaption></figure>`).join('')}</body>`;
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 2560, height: 1500 } });
await p.setContent(html); await p.screenshot({ path: 'out/contact.png', fullPage: true }); await b.close();
console.log(`frames=${n} (${(n / composition.fps).toFixed(1)}s)`);

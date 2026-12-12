// Record one take of an episode: node capture/record.mjs <episode>
// Loads episodes/<episode>/flow.mjs (default export: async (h) => {...}, optional `preflight`).
// Output: out/takes/<episode>/<timestamp>/{main,...}.webm, timeline.json, storyboard.json, shots/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runTake } from '../lib/harness.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const episode = process.argv[2];
const episodes = fs.readdirSync(path.join(root, 'episodes'));
if (!episode || !episodes.includes(episode)) {
  console.error(`Usage: npm run record -- <episode>\nEpisodes: ${episodes.join(', ')}`);
  process.exit(2);
}
const mod = await import(pathToFileURL(path.join(root, 'episodes', episode, 'flow.mjs')).href);
await runTake({ root, episode, flow: mod.default, preflight: mod.preflight });

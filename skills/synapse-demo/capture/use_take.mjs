// Copy a recorded take (videos, stills, timeline, storyboard) into public/take/ for Remotion.
// Usage: npm run use-take -- <episode> [take-timestamp]   (default: latest complete take)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [episode, wanted] = process.argv.slice(2);
const takesDir = path.join(root, 'out', 'takes', episode ?? '');
if (!episode || !fs.existsSync(takesDir)) {
  console.error('Usage: npm run use-take -- <episode> [take]\n(no takes found for that episode)');
  process.exit(2);
}
const complete = d => {
  const f = path.join(takesDir, d, 'timeline.json');
  return fs.existsSync(f) && JSON.parse(fs.readFileSync(f, 'utf8')).complete;
};
const name = wanted ?? fs.readdirSync(takesDir).filter(complete).sort().at(-1);
if (!name) throw new Error(`No complete takes in ${takesDir}`);
const dest = path.join(root, 'public', 'take');
fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(path.join(takesDir, name), dest, { recursive: true });
console.log(`Using ${episode}/${name} -> public/take/`);

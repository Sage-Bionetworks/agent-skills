// Optional: generate voice narration for the take in public/take/ (run after `npm run use-take`).
//
// One line per storyboard step (its `narration`, else its `caption`; "" = silent), plus
// storyboard.narration.intro / .outro. Writes public/take/narration/manifest.json (+ audio files),
// which the Remotion composition picks up automatically: clips stretch (holding their last frame)
// so no line is cut off. Delete public/take/narration/ to render without narration.
//
// Usage: npm run narrate                       # provider from NARRATION_PROVIDER (default: none)
//        npm run narrate -- --provider none    # no audio; estimated timing, to preview pacing
//        npm run narrate -- --provider openai  # needs OPENAI_API_KEY
// Config (environment or skills/synapse-demo/.env): see SKILL.md "Narration".
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Settings from the real environment, else this skill's .env (gitignored; loadEnvFile doesn't
// overwrite variables that are already set).
if (fs.existsSync(path.join(root, '.env'))) process.loadEnvFile(path.join(root, '.env'));

const arg = name => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const provider = arg('provider') ?? process.env.NARRATION_PROVIDER ?? 'none';

const takeDir = path.join(root, 'public', 'take');
const sbPath = path.join(takeDir, 'storyboard.json');
if (!fs.existsSync(sbPath)) {
  console.error('No take loaded: run `npm run use-take -- <episode>` first.');
  process.exit(2);
}
const sb = JSON.parse(fs.readFileSync(sbPath, 'utf8'));

// ---------------------------------------------------------------- lines to speak
const lines = [];
if (sb.narration?.intro) lines.push({ key: 'intro', text: sb.narration.intro });
for (const step of sb.steps) {
  const text = step.narration ?? step.caption;
  if (text) lines.push({ key: step.id, text });
}
if (sb.narration?.outro) lines.push({ key: 'outro', text: sb.narration.outro });

// ---------------------------------------------------------------- providers
const providers = {
  // No audio: estimate speaking time (≈2.7 words/s, measured on OpenAI gpt-4o-mini-tts "marin";
  // "sage" with the same style was ≈2.1 words/s) so pacing can be previewed without a key.
  none: {
    describe: () => ({ provider: 'none' }),
    synthesize: null,
  },
  openai: {
    describe: () => ({
      provider: 'openai',
      model: process.env.NARRATION_MODEL ?? 'gpt-4o-mini-tts',
      voice: process.env.NARRATION_VOICE ?? 'marin',
      instructions: process.env.NARRATION_INSTRUCTIONS
        ?? 'A researcher showing a colleague a useful tool. Relaxed, natural, lightly informal.',
    }),
    async synthesize(text, cfg) {
      const key = process.env.OPENAI_API_KEY;
      if (!key) throw new Error('OPENAI_API_KEY is not set (environment or skills/synapse-demo/.env).');
      const body = { model: cfg.model, voice: cfg.voice, input: text, response_format: 'mp3' };
      if (!cfg.model.startsWith('tts-1')) body.instructions = cfg.instructions; // tts-1 has no style control
      const res = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`OpenAI TTS ${res.status}: ${(await res.text()).slice(0, 300)}`);
      return Buffer.from(await res.arrayBuffer());
    },
  },
};

const impl = providers[provider];
if (!impl) {
  console.error(`Unknown provider "${provider}". Available: ${Object.keys(providers).join(', ')}`);
  process.exit(2);
}
const cfg = impl.describe();

// ---------------------------------------------------------------- generate (cached)
const cacheDir = path.join(root, 'out', 'narration-cache');
const outDir = path.join(takeDir, 'narration');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });

const remotionBin = path.join(root, 'node_modules', '.bin', 'remotion');
const durationOf = file => {
  const out = execFileSync(remotionBin, ['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1', file], { encoding: 'utf8' });
  return Number(out.trim().split('\n').pop());
};

const manifest = { ...cfg, aiVoice: provider !== 'none', lines: {} };
for (const { key, text } of lines) {
  if (!impl.synthesize) {
    const words = text.split(/\s+/).length;
    manifest.lines[key] = { text, seconds: Math.round((words / 2.7 + 0.3) * 100) / 100, file: null };
    continue;
  }
  const hash = crypto.createHash('sha256').update(JSON.stringify({ ...cfg, text })).digest('hex').slice(0, 16);
  const cached = path.join(cacheDir, `${hash}.mp3`);
  if (!fs.existsSync(cached)) {
    process.stdout.write(`  synthesizing ${key}… `);
    fs.writeFileSync(cached, await impl.synthesize(text, cfg));
    console.log('ok');
  }
  const file = `${key}.mp3`;
  fs.copyFileSync(cached, path.join(outDir, file));
  manifest.lines[key] = { text, seconds: durationOf(cached), file };
}
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

const total = Object.values(manifest.lines).reduce((n, l) => n + l.seconds, 0);
console.log(`Narration (${provider}): ${lines.length} lines, ${total.toFixed(1)} s of speech -> public/take/narration/`);
for (const [k, l] of Object.entries(manifest.lines)) console.log(`  ${k.padEnd(14)} ${l.seconds.toFixed(1)}s  ${l.text}`);

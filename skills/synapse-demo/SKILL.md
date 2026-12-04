---
name: synapse-demo
description: Record short, polished demo videos of Synapse features — scripted Playwright capture of the real UI, edited with Remotion; one sub-skill per demo episode; any Synapse program can point an episode at its own sandbox project
---

You produce short (≈60–90 s, 1080p MP4) demo videos of Synapse features. The real synapse.org UI
is driven by a **scripted Playwright flow** (deterministic and re-recordable — not a computer-use
agent), then **Remotion** cuts the recording into a video with a title card, captions, zooms,
fast-forwards and an end card. Each demo is an **episode** with its own stage data, flow and
storyboard.

Episodes ship with the stage they were recorded on (e.g. a project, folder and schema from one
program). To film one for your program, point it at your own sandbox with a local override — see
**Adapting to your program**.

## Episodes

| Episode | What it shows | Sub-skill | Status |
|---|---|---|---|
| `curie-document-upload` | Curator → Curie → upload a methods PDF → Curie fills the metadata grid | [episodes/curie-document-upload/EPISODE.md](episodes/curie-document-upload/EPISODE.md) | Recorded Dec 2026 — **remake when the Curator "AI Assistant" sidebar ships** |

To make a demo, read the episode's `EPISODE.md` and follow it. To make a new demo, follow
**Creating an episode** below and add a row here.

## Layout

```
skills/synapse-demo/
  SKILL.md                  this file: shared tooling, pipeline, lessons learned
  package.json              npm scripts (below); Playwright + Remotion
  lib/harness.mjs           capture harness: profile launch, preflight, cursor overlay, timeline, stills
  lib/curator.mjs           Curator/Curie selectors and helpers (reuse in Curator episodes)
  capture/                  login, session check, record runner, take selector, HTML->PDF
  remotion/                 generic composition: storyboard + timeline -> video
  episodes/<episode>/
    EPISODE.md              sub-skill: purpose, stage, flow, known behaviour, how to run
    storyboard.json         titles, captions, zooms, speed-ups, outro
    flow.mjs                the scripted browser flow (default export) + optional preflight
    stage/                  stage.json (+ your stage.local.json), documents, reset script
  .auth/  .stage/  .env  out/  public/take/   local only (gitignored)
```

## One-time setup

The scripts write into the skill folder (`.auth/`, `.stage/`, `out/`, `public/take/`). Work in a
clone of this repository, or copy `skills/synapse-demo/` somewhere writable — not in a plugin
install directory, which is replaced on update.

```bash
cd skills/synapse-demo
npm install
npx playwright install chromium     # downloads the browser build matching this Playwright
npm run login                       # headed browser: log in to Synapse, then CLOSE THE WINDOW
npm run check                       # headless: confirms the saved profile is logged in (out/session_check.png)
```

- `.auth/profile` is a full Chromium profile. If you sign in through Google it holds **Google
  session cookies** — treat it as a credential: never commit, copy or share it; delete it when done.
- Only one process can use the profile at a time. Close the login/codegen window before recording
  (don't kill it with `pkill -f <pattern>` — the pattern can match your own shell).
- Sessions expire; if a take's preflight says "Not logged in", rerun `npm run login`.

## Authentication

| What | Used by | How |
|---|---|---|
| Synapse **browser session** for the recording account | `record`, `check` | `npm run login` once; saved in `.auth/profile` |
| Synapse **API token** | episode stage/reset scripts (Python) | `SYNAPSE_AUTH_TOKEN`, else `~/.synapseConfig`. Needs edit access to the stage folder and permission to create views/tasks in its project |
| TTS API key (optional) | `npm run narrate` | `skills/synapse-demo/.env` (see *Narration*) |

The token and the recording account can differ (e.g. a service account sets the stage, a demo
account appears on camera); see *Know whose token you hold* in Lessons learned.

## Adapting to your program

Episodes are written against one sandbox, but the flows only depend on the stage settings:

1. **Pick a sandbox.** A development project of yours where demo tasks and views can be created
   and deleted, with a folder of a few small files to curate. Grant the recording account access.
2. **Override the stage locally.** Copy `episodes/<episode>/stage/stage.json` to
   `stage.local.json` (gitignored) next to it and change what differs — typically the folder and
   the registered JSON schema (`schema_uri`; pin a version so takes are reproducible). Scripts read
   `stage.json`, then overlay `stage.local.json`.
3. **Swap the content.** Make any uploaded document synthetic, labelled as such, and consistent
   with your files and schema (see the episode's *Stage* section). Edit `storyboard.json`
   captions/narration if the wording is program-specific.
4. **Run the episode's reset and pipeline as usual.** If the episode is generally useful,
   contribute your stage as an example or a new episode.

## Pipeline (every take)

```bash
# 1. reset the episode's stage (see its EPISODE.md)
npm run record -- <episode>          # headless; HEADED=1 to watch. -> out/takes/<episode>/<ts>/
npm run use-take -- <episode> [ts]   # copy latest *complete* take into public/take/
npm run narrate                      # optional: voice narration (see Narration)
npm run studio                       # preview/tweak in Remotion Studio
npm run render -- out/<episode>.mp4  # final MP4 (h264, CRF 18)
npm run contact                      # 16-frame contact sheet of the edit -> out/contact.png
```

A take folder holds one `.webm` per browser page (a new tab = a new video), `timeline.json`
(each storyboard step's start time in ms from that page's video start), `storyboard.json`, and
full-resolution `shots/*.png` with element bounding boxes (used for zoom targets and the end card).
`timeline.complete` is false if the flow threw; `use-take` skips those.

Capture quality: Playwright records VP9 WebM at roughly 0.6–0.8 Mbps for 1080p. That is crisp at 1×
but shows compression artifacts when magnified, so zooms are capped at 1.6× in `Demo.tsx`. For a
sharper close-up of a static moment, show the full-resolution still from `shots/` instead of the video.

## How the edit is built (remotion/)

`computeSegments` turns the timeline into clips: each storyboard step plays from its mark (minus
300 ms) to the next mark on the same page; a page's last step holds 2.2 s. Per step, `storyboard.json`
sets:

- `caption` — lower-third text (not re-animated when consecutive steps share a caption)
- `speedup` — playback rate with a "▶▶ N×" badge; use for waiting (agent thinking, uploads)
- `zoom` — named target mapped in `segments.ts` `ZOOM_SHOTS` to a still's bounding box; eases in/out
  (only zoom when the action stays inside that box — a modal opening elsewhere gets cropped)
- `maxSeconds` — cap the source duration of a step (trim dead waits, e.g. after clicking Save)

Top-level fields: `title`, `subtitle`, `outro {headline, lines, url}`, `fps`, `width`, `height`,
plus any episode-specific settings the flow reads (e.g. `prompt`). Intro is 3.2 s, outro 4.5 s.

Remotion bundles its own ffmpeg (no system install needed; it is a minimal build — e.g. no `fps`/`tile`
filters, hence `npm run contact` renders stills instead) and downloads a headless Chrome on first
render. **Licensing:** Remotion is free for non-profit organizations (Sage Bionetworks included) —
see the license quiz, https://www.remotion.dev/license/quiz#nonprofit-charity. Other organizations
should check https://www.remotion.dev/license before publishing videos made with it.

## Narration (optional text-to-speech)

Narration reads one line per step over the edit. It is optional: without it the video is silent
with captions. Remotion picks it up from `public/take/narration/` automatically; delete that folder
(or re-run `use-take`) to go back to silent.

- **Script:** each storyboard step's `narration` (defaults to its `caption`; `""` = silent), plus
  top-level `narration.intro` / `narration.outro`. Write narration as fuller spoken sentences and keep
  captions as short headlines; each line plays once, at the step's first clip.
- **Timing:** a clip stretches to fit its line (+0.6 s), holding its last frame (`Freeze`); sped-up
  clips keep their speed-up under normal-speed speech. Intro/outro lengthen to fit too.
- **Providers:** `npm run narrate -- --provider none` needs no key — it estimates speaking time
  (≈2.7 words/s, measured with OpenAI `marin`; voices differ — `sage` ≈2.1) so you can preview pacing and total length. `--provider openai` calls OpenAI's speech
  API (`/v1/audio/speech`). Set the provider and key in the environment or in `skills/synapse-demo/.env` (gitignored —
  check with `git check-ignore -v .env` before adding a key; copy `.env.example`): `NARRATION_PROVIDER`, `OPENAI_API_KEY`, optional `NARRATION_MODEL`
  (default `gpt-4o-mini-tts`), `NARRATION_VOICE` (default `marin`), `NARRATION_INSTRUCTIONS` (speaking
  style; default "A researcher showing a colleague a useful tool. Relaxed, natural, lightly informal." — a plain demo-narrator style
  sounded salesy for this audience; ignored by `tts-1` models). Model and voice names change over time — check the provider's docs.
- **Cost control:** audio is cached in `out/narration-cache/` by provider + model + voice + style +
  text, so re-renders and caption-only edits don't re-synthesize unchanged lines.
- **Disclosure:** when narration uses a synthetic voice, the end card adds "Narration: AI-generated
  voice" because OpenAI's usage policies require telling listeners the voice is AI-generated
  (https://openai.com/policies/usage-policies/). Keep it; other providers have similar terms.
- **Adding a provider:** add an entry to `providers` in `capture/narrate.mjs` with `describe()`
  (settings that affect the audio; part of the cache key) and `synthesize(text, cfg)` returning MP3
  bytes. Narration text is sent to the provider — it is your storyboard copy, but don't put anything
  in it you wouldn't publish.

## Creating an episode

1. **Confirm the feature is live on synapse.org** (see *Researching the Synapse UI*). Don't film
   features behind unset flags or not yet in a `synapse-react-client` release.
2. **Stage the data** in a sandbox project (your program's development project). Prefer a
   dedicated or disposable folder; back up anything you delete. Keep IDs and other
   program-specific settings in `stage/stage.json` so others can override them with
   `stage.local.json` (read both via `loadStage` in `lib/harness.mjs`, or `h.stage` in flows). Make any document the demo uploads
   **synthetic and labelled as such**.
3. **Write a reset script** in `stage/` that returns Synapse to the pre-take state (dry run by
   default, `--apply` to write). Every take must start from an identical state.
4. **Do a run-through with codegen** using the saved profile, to learn the real flow and selectors:
   `npx playwright codegen --user-data-dir=.auth/profile --viewport-size=1920,1080 -o out/codegen.spec.js <start-url>`
   Keep role/name selectors; drop clicks on generated class names (`css-18r5t5g`, `_actions_2es7d_28`).
5. **Write `flow.mjs`** with the harness (`h.mark`, `h.glideClick`, `h.shot`, `h.hold`) and, for
   Curator, `lib/curator.mjs`. Export a `preflight` that refuses to record from a dirty stage.
6. **Write `storyboard.json`** with one step per `h.mark` id, then record, `use-take`, and iterate
   in Studio.
7. **Write `EPISODE.md`** (purpose, stage, flow, known behaviour, run commands) and add it to the
   table above. Record the recording date + `synapse-react-client` version, and check upstream for
   merged-but-unreleased UI changes to the feature; if any, add a *Remake needed* section (what
   changes, flag/ticket/commit, how to tell it shipped, checklist) and note it in the Status column.

## Researching the Synapse UI (no local monorepo needed)

The web UI is built from `Sage-Bionetworks/synapse-web-monorepo` (`synapse-react-client`). Use
the upstream repo, not a fork — forks can be months behind. With `gh`:

```bash
R=repos/Sage-Bionetworks/synapse-web-monorepo
SRC=packages/synapse-react-client/src
gh api -H "Accept: application/vnd.github.raw" "$R/contents/$SRC/components/SynapseChat/GridAgentChat.tsx"   # read a file
gh api "$R/commits?path=$SRC/components/SynapseChat&per_page=10" \
  --jq '.[] | "\(.sha[0:9]) \(.commit.committer.date[0:10]) \(.commit.message|split("\n")[0])"'          # recent changes
gh search code "<symbol>" --repo Sage-Bionetworks/synapse-web-monorepo --json path --jq '.[].path'          # find code
```

**Is a change released?** Releases are tagged `synapse-react-client/vX.Y.Z`. Compare a commit to a tag:
`gh api "$R/compare/<sha>...synapse-react-client/<tag>" --jq .status` → `ahead`/`identical` means the
release contains it; `behind` means it doesn't. List tags with `gh api "$R/tags?per_page=10" --jq '.[].name'`.
A merged-but-unreleased feature will not be on synapse.org, whatever settings you toggle.

**Feature flags.** `useGetFeatureFlag` uses the server value from
`https://www.synapse.org/Portal/featureflags` (also `staging.synapse.org`) if set; if unset, the
user's **Experimental Features** choices decide (cookies `SynapseTestWebsite` = "enable all",
`SynapseExperimentalFeatures` = per-flag list). The harness preflight clears both so takes show the
standard UI. The Synapse Web Client (GWT shell) is not public; its lazy-loaded chunks can't easily be
grepped, so rely on the monorepo + release tags.

## Lessons learned (apply to every episode)

- **Don't wait for `networkidle` on Synapse pages** — they poll and never go idle. Use `load`, then
  wait for a specific element.
- **Save videos via `video.path()`, not `saveAs()`.** With a persistent profile, closing the context
  closes the browser, after which `saveAs()` fails; the harness reads paths first, then moves files.
- **New tabs are new videos.** Curator's "Open Curator" opens a tab; `h.trackPage` it so it gets its
  own video and timeline.
- **Headless video has no cursor.** The harness injects one (with click ripple); always move with
  `h.glideClick` so viewers can follow.
- **Dismiss the cookie-consent banner in preflight** (it otherwise covers the bottom of the frame).
- **Accessible names are inconsistent.** Some icon buttons have none (Curie's ×): fall back to
  MUI's `data-testid` icons (`button:has([data-testid="CloseIcon"])`), never to hashed class names.
- **Run stage scripts with `python -I`.** Without it, a stray `.py` file in the working directory
  (e.g. a `resource.py`) can shadow a stdlib module and break `synapseclient` imports.
- **Know whose token you hold.** `~/.synapseConfig` may be a service account, not the account you
  record as. Per-user objects (grid sessions, chat sessions) can't be read or
  cleared with it — design resets around that (see the Curie episode's file-view trick).
- **Surface product issues to the user — don't bury them in episode docs.** Takes often reveal
  UI/UX bugs or agent mistakes (wrong values, misleading messages, confusing flows). Tell the user;
  if they want a record, write it to `out/<episode>_issues.md` (gitignored), with the take folder and
  `shots/` still for each issue, what happened vs. what was expected, and any caveats (e.g. the
  script's own behaviour). Keep `EPISODE.md` about how to film, not about product bugs.
- **Agent features are slow, chatty and non-deterministic.** Show the first exchange at real speed,
  fast-forward the rest, and end on the result. Output differs per take — review each take's
  `shots/` before rendering, and don't caption claims (e.g. "all validation errors cleared") the
  take doesn't show.
- **Judge an agent's progress by the app state, not its wording.** Text heuristics fail both ways:
  keywords ("confirm") fire on statements and stray replies derail the agent, while "ends with ?"
  misses requests like "Once you confirm, I'll…". Reply until the UI shows the result (e.g. a
  validation count changes), with a round limit, and fail the take if it never does.

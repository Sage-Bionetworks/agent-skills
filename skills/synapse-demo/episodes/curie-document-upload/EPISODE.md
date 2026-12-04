# Episode: Curie fills metadata from an uploaded document

A data contributor opens a curation task in **Synapse Curator**, opens **Curie** (Curator's AI
assistant), attaches a methods document, and asks Curie to fill in the metadata. Curie maps the
document onto the template, asks for confirmation, and fills the grid; the changes are synced to
Synapse.

Shared tooling, pipeline and general gotchas: [../../SKILL.md](../../SKILL.md).

## ⚠ Remake needed when the "AI Assistant" sidebar ships

This episode was recorded (Dec 2026, synapse-react-client v4.0.53) with Curie as a **floating
draggable panel titled "Curie"**. A redesign is merged upstream but **unreleased** at recording time:

- **What changes:** Curie docks as a **sidebar titled "AI Assistant"** beside the grid, with a welcome
  screen (filling today's blank message area), restyled suggested prompts and composer buttons, and
  the grid's attachment limits passed in. The current video will look outdated once it ships.
- **Where:** feature flag `GRID_AGENT_SIDEBAR` ("Curator AI Assistant Sidebar" in Experimental
  Features), Jira SWC-7953; key commit `88873416e` "Gate the chat's refreshed design on its feature
  flag…" (Nov 30 2026) in `Sage-Bionetworks/synapse-web-monorepo`.
- **How to tell it has shipped:** (1) a `synapse-react-client/v*` tag contains the commit —
  `gh api repos/Sage-Bionetworks/synapse-web-monorepo/compare/88873416e...synapse-react-client/<tag> --jq .status`
  returns `ahead`/`identical`; and (2) it is on for users — `https://www.synapse.org/Portal/featureflags`
  sets `GRID_AGENT_SIDEBAR: true`, or the flag at least appears under Experimental Features (if it is
  only opt-in, decide whether to film the opt-in UI or wait for general availability).
- **Remake checklist:**
  1. Re-run codegen on a reset stage (SKILL.md, *Creating an episode* step 4) to capture the new flow.
  2. Update `lib/curator.mjs` — `curie()` scopes to `.react-draggable` and closes via `.drag-handle button`;
     both are dialog-specific. The sidebar may not need closing at all (the grid stays visible), so the
     `grid-filled` step may become "scroll/glance at the grid" instead of "close the panel".
  3. Re-check the busy signal (`Add files` disabled while responding) and the attach dialog labels.
  4. Revisit `storyboard.json`: captions ("Open Curie…" → the new name), the `chat-input` zoom target,
     and possibly a short beat on the welcome screen.
  5. Update this file's flow table and *Known behaviour*, and the recording date/version above.

## Stage

The episode needs a **sandbox folder of a few small files** bound to a **registered JSON schema**,
plus a **synthetic document** describing those files. Settings live in `stage/stage.json`:

| Key | Meaning | Shipped value (recorded example) |
|---|---|---|
| `folder_id` | Upload folder; its project is derived | `syn51197405` — "IHC Dataset", 5 TIFFs `ROI-a.tiff` … `ROI-e.tiff`, in the NF Developer Project |
| `schema_uri` | Registered schema `$id`, bound to the folder by the reset; pin a version | `org.synapse.nf-imagingassaytemplate-12.7.31` |
| `task_name` | Task name on the card (optional; default `<folder name> (<folder id>)`) | `IHC Dataset (syn51197405)` |
| `instructions` | Task instructions | Imaging-specific text with a tip to upload a methods document |
| `document` | File uploaded to Curie on camera (relative to the episode) | `stage/ihc_methods.pdf` |
| `view_name`, `assignee_principal_id` | Optional: file view name; task assignee (default unassigned) | — |

**Use your own stage:** create `stage/stage.local.json` (gitignored) with the keys that differ;
it overlays `stage.json` for both the reset and the recording. For example:

```json
{
  "folder_id": "syn00000000",
  "schema_uri": "org.example-mytemplate-1.0.0",
  "task_name": "My Assay Dataset",
  "instructions": "Add metadata for these files. Tip: upload your methods document in the chat.",
  "document": "stage/my_methods.pdf"
}
```

**The document** is what Curie reads, so it decides how good the take looks. Make it synthetic and
say so on the page, give one row per file **using the files' exact names**, and cover the schema's
required fields with values that are valid in it (enums spelled as the schema spells them). Write
it as HTML and render a PDF with `npm run pdf -- episodes/curie-document-upload/stage/<doc>.html`.
It is uploaded on camera, never pre-uploaded to Synapse. The shipped `ihc_methods.html` is a
worked example: a methods paragraph (platform, assay, file format, diagnosis, genotype) plus a
5-row sample manifest (individual, sex, age, tumor type, organ, assay target).

The reset writes `.stage/current_task.json` (task id, name, project). The recording films that
task's card on the project's Tasks and Actions tab; other tasks in the project are fine.

## Reset (before every take)

```bash
python -I episodes/curie-document-upload/stage/reset_stage.py           # dry run
python -I episodes/curie-document-upload/stage/reset_stage.py --apply
```

Why it works this way:

- Curator reopens the **latest grid session for the task's source (its file view)**, so a second
  take would open with the previous take's values. Grid sessions belong to the user who opened
  them, so a token for another account (e.g. a service account setting the stage) can't see or
  delete the recording account's sessions.
- So the reset gives the task a **new file view**: it clears the schema's fields from the files'
  annotations, deletes the folder's old task(s) and **their file views first** (storing an entity
  whose name already exists updates it in place — same ID, same grid), then binds the schema and
  creates a new view + task with synapseclient's `create_file_based_metadata_task`. The task name
  on screen stays the same; task and file-view IDs change.
- Requires `synapseclient>=4.13` (Python). The new view is created inside the upload folder.

## Flow (`flow.mjs`) and selectors

| Step id | Action | Selector / signal |
|---|---|---|
| `tasks` | Tasks and Actions; the stage's task card | `button "Next step Open Curator"` in the card containing the task name (`taskOpenCuratorButton`) |
| `open-curator` | Click it — **opens a new tab** (second video) | `ctx.waitForEvent('page')` |
| `grid-empty` | Empty grid, "Validation errors" banner (zoom) | `text "Validation errors"` |
| `open-curie` | Open the assistant | `button "Open Curie"` → panel `.react-draggable` with `textbox "Message Curie"` |
| `attach` | **+** → "Click to upload" → choose PDF → Done | `button "Add files"`, file chooser, `button "Done"` |
| `prompt` | Suggested prompt chip, then send | `button "Help me fill this out"`, `button "Send message"` |
| `curie-working` | Curie reads and maps (×10) | busy ⇔ `Add files` is **disabled** |
| `confirm` | Type `confirmReply` and send (1×) — repeated until the grid changes | `validationErrorCount()` drops below its starting value; max 5 rounds; take fails if it never drops |
| `applying` | Curie writes to the grid (×16) | marked right after each confirmation is sent |
| `grid-filled` | Close the panel to reveal the grid; zoom on the validation banner | header × has no name or icon test id: `.drag-handle button` |
| `sync` | **Sync Changes** writes grid values to the files' annotations (capped at 5 s) | `button "Sync Changes"`; a success toast appears |

## Known behaviour (Dec 2026, synapse-react-client v4.0.53)

- **Confirmations vary:** 0–2 rounds per take, in varied wording — sometimes a question, sometimes
  "Once you confirm … I'll preview the full update before applying anything." Hence the flow watches the
  grid's validation-error count rather than Curie's text. Prompt-to-filled took ≈1–2.5 min; the
  storyboard fast-forwards it.
- **Output varies per take — review `shots/curie-done.png` and `shots/grid-filled.png` every time.**
  Use a take only if `grid-filled.png` shows "No validation errors" and the values match the document
  (spot-check the synced annotations via the API); otherwise reset and re-take. If a take shows Curie
  getting something wrong, tell the user rather than recording it here (optionally log it to
  `out/curie-document-upload_issues.md`; see SKILL.md).
- **Blank chat area:** the panel opens with a large empty message area above the suggested prompts
  (no welcome content in this release). It's on screen for ~1 s; zoom on the input instead.
- **Grid edits are not saved until "Sync Changes".** Without syncing, file annotations stay empty.
- **Sidebar redesign pending** — see *Remake needed* at the top. "Enable all" experimental features
  does not show it yet, because the code isn't in a release.
- Attachments accept PDF, JSON, TXT, CSV, TSV; up to 20 files, 100 MB each.

## Run

```bash
cd skills/synapse-demo
python -I episodes/curie-document-upload/stage/reset_stage.py --apply
npm run record -- curie-document-upload
npm run use-take -- curie-document-upload
npm run render -- out/curie-document-upload.mp4
npm run narrate -- --provider openai  # optional; or --provider none to preview pacing
npm run render -- out/curie-document-upload_narrated.mp4
npm run contact                      # review: out/contact.png
```

Recorded example (NF Developer Project stage): 50 s silent; 63 s narrated (OpenAI
`gpt-4o-mini-tts`, voice `marin`, colleague style), 1080p.

Re-run the reset after every take (the take itself writes annotations via Sync Changes).

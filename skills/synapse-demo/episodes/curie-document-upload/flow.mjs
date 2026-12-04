// Episode: upload a methods document to Curie and let it fill the Curator grid.
// Steps must match ids in storyboard.json.
import path from 'node:path';
import { synapsePreflight } from '../../lib/harness.mjs';
import {
  attachFile, curie, taskOpenCuratorButton, tasksUrl, validationErrorCount, waitForCurie,
} from '../../lib/curator.mjs';

// The reset writes .stage/current_task.json (harness: stage.current) with the task to film.
export async function preflight({ profileDir, stage }) {
  const task = stage.current;
  if (!task) throw new Error('No .stage/current_task.json: run the stage reset with --apply (see EPISODE.md).');
  await synapsePreflight(profileDir, tasksUrl(task.project_id), async page => {
    const button = taskOpenCuratorButton(page, task.task_name);
    await button.first().waitFor({ timeout: 60_000 }).catch(() => {});
    const cards = await button.count();
    if (cards !== 1) {
      throw new Error(`Expected 1 task card named "${task.task_name}", found ${cards}. Run the stage reset (see EPISODE.md).`);
    }
  });
}

export default async function flow(h) {
  const { ctx, page, board, stage } = h;
  const task = stage.current;

  await page.goto(tasksUrl(task.project_id), { waitUntil: 'load', timeout: 60_000 });
  const openCurator = taskOpenCuratorButton(page, task.task_name);
  await openCurator.waitFor({ timeout: 60_000 });
  await page.mouse.move(960, 700);
  await h.hold(page, 1500);

  h.mark(page, 'tasks');
  await h.shot(page, 'tasks', openCurator);
  await h.hold(page, 1500);

  // Curator opens in a new tab -> its own video.
  const tabP = ctx.waitForEvent('page');
  h.mark(page, 'open-curator');
  await h.glideClick(page, openCurator);
  const cur = await tabP;
  h.trackPage(cur, 'curator');
  const c = curie(cur);
  await c.openButton.waitFor({ timeout: 90_000 });
  const banner = cur.getByText('Validation errors').first();
  await banner.waitFor({ timeout: 60_000 }).catch(() => {});
  await cur.mouse.move(1300, 700);
  await h.hold(cur, 1200);

  h.mark(cur, 'grid-empty');
  await h.shot(cur, 'grid-empty', banner);
  const errorsBefore = await validationErrorCount(cur);
  if (!errorsBefore) throw new Error('Grid shows no validation errors: stage is not empty (run the reset).');
  await h.hold(cur, 2500);

  h.mark(cur, 'open-curie');
  await h.glideClick(cur, c.openButton);
  await c.input.waitFor({ timeout: 60_000 });
  await h.hold(cur, 1200);

  h.mark(cur, 'attach');
  await attachFile(h, cur, c, path.join(h.episodeDir, stage.document));
  await h.shot(cur, 'attached', c.input);

  h.mark(cur, 'prompt');
  await h.glideClick(cur, c.prompt(board.prompt));
  if (!(await c.input.inputValue())) await c.input.pressSequentially(board.prompt, { delay: 40 });
  await h.hold(cur, 500);
  await h.glideClick(cur, c.send);

  h.mark(cur, 'curie-working');
  await waitForCurie(cur, c);
  h.endMark(cur, 'curie-working');

  // Curie asks before writing (0-2 rounds seen, varied wording). Keep confirming until the grid
  // shows its changes (validation-error count drops), then stop.
  const applied = async () => (await validationErrorCount(cur)) < errorsBefore;
  for (let i = 0; i < board.maxConfirmations && !(await applied()); i++) {
    h.mark(cur, 'confirm', { round: i + 1 });
    await h.glideClick(cur, c.input, { pause: 150 });
    await c.input.pressSequentially(board.confirmReply, { delay: 60 });
    await h.glideClick(cur, c.send);
    h.mark(cur, 'applying', { round: i + 1 });
    await waitForCurie(cur, c);
    h.endMark(cur, 'confirm');
  }
  await h.shot(cur, 'curie-done', c.panel);
  if (!(await applied())) throw new Error('Curie did not change the grid; not a usable take.');

  await h.glideClick(cur, c.close);
  await h.hold(cur, 1200);
  h.mark(cur, 'grid-filled');
  await h.shot(cur, 'grid-filled', cur.getByText(/validation errors/i).first());
  await h.hold(cur, 4500);

  // Grid edits live in the grid session until synced back to the files' annotations.
  if (board.sync) {
    h.mark(cur, 'sync');
    await h.glideClick(cur, cur.getByRole('button', { name: 'Sync Changes' }));
    await h.hold(cur, 5000); // no reliable completion signal; Synapse never goes network-idle
    await h.shot(cur, 'synced');
  }
  h.mark(cur, 'end');
  await h.hold(cur, 1500);
}

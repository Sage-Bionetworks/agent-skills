// Helpers for episodes that film Synapse Curator and its AI assistant, Curie.
// Selectors verified against synapse.org prod, Dec 2026 (synapse-react-client v4.0.5x).

export const tasksUrl = projectId => `https://www.synapse.org/Synapse:${projectId}/metadata/`;

// A task card's "Open Curator" button. Opens Curator in a NEW TAB.
export const openCuratorButton = page => page.getByRole('button', { name: 'Next step Open Curator' });

// The "Open Curator" button on the card for one task, by its display name, so the project can hold
// other tasks. Cards have no stable test id: take the innermost element containing both the name
// and a button (descendants come after ancestors in document order, so `.last()`).
export const taskOpenCuratorButton = (page, taskName) =>
  page.locator('div')
    .filter({ hasText: taskName })
    .filter({ has: openCuratorButton(page) })
    .last()
    .getByRole('button', { name: 'Next step Open Curator' });

// Curie is a draggable MUI panel, not role="dialog": scope to the panel holding its textbox.
export function curie(page) {
  const input = page.getByRole('textbox', { name: 'Message Curie' });
  const panel = page.locator('.react-draggable').filter({ has: input });
  return {
    input,
    panel,
    openButton: page.getByRole('button', { name: 'Open Curie' }),
    addFiles: panel.getByRole('button', { name: 'Add files' }),
    send: panel.getByRole('button', { name: 'Send message' }),
    // The header × has no accessible name or icon test id; it's the button in the title bar.
    close: panel.locator('.drag-handle button').first(),
    prompt: text => panel.getByRole('button', { name: text }),
  };
}

// Curie disables "Add files" while it is responding. Wait for one full response cycle.
export async function waitForCurie(page, c, { timeoutMs = 15 * 60_000 } = {}) {
  const addFiles = await c.addFiles.elementHandle();
  await page.waitForFunction(el => el.disabled, addFiles, { timeout: 20_000 })
    .catch(() => {}); // the response may already have started (or finished)
  await page.waitForFunction(el => !el.disabled, addFiles, { timeout: timeoutMs });
  await page.waitForTimeout(800);
}

// Number in the grid's "Validation errors" banner (0 if the banner is gone).
// Use the GRID, not Curie's wording, to decide whether Curie has applied its changes: Curie asks
// for confirmation in varied phrasings (not always ending in "?") and also writes "confirm" in
// statements, so text heuristics both miss requests and answer non-questions.
export async function validationErrorCount(page) {
  const banner = page.getByText('Validation errors').first();
  if (!(await banner.isVisible().catch(() => false))) return 0;
  const text = await banner.locator('xpath=..').innerText().catch(() => '');
  const m = text.match(/Validation errors\s*(\d+)/i);
  return m ? Number(m[1]) : 0;
}

// Attach a local file through "Add files" -> "Click to upload" -> Done.
export async function attachFile(h, page, c, filePath) {
  await h.glideClick(page, c.addFiles);
  const chooser = page.waitForEvent('filechooser');
  await h.glideClick(page, page.getByText('Click to upload'));
  await (await chooser).setFiles(filePath);
  await page.waitForTimeout(1500); // upload progress
  await h.glideClick(page, page.getByRole('button', { name: 'Done' }));
  await page.waitForTimeout(800);
}

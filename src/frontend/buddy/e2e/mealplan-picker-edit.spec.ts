import { expect, test } from './support/auth-fixture';
import { createChild, uniqueName } from './support/guardian-data';

// Editing the name in a closed meal picker (#348): Escape closes the list but leaves the label in the
// field with its text selected. Typing then searches for what was typed, and Backspace or Delete
// searches for everything instead of leaving the old name behind as a search. Runs as a disposable
// guardian with one child for the same reason as mealplan-assignment.spec.ts.
test('guardian edits the name in a closed meal picker without losing the search', async ({
  page,
  loginAs,
  newGuardian,
}) => {
  const guardian = await newGuardian();
  await loginAs(guardian);
  await createChild(page);

  const prefix = uniqueName('E2E Pick');
  const mealNames = [`${prefix} A`, `${prefix} B`];

  await page.goto('/guardian/mealplan');
  await expect(page.getByRole('heading', { name: "This week's plan" })).toBeVisible();

  for (const name of mealNames) {
    await page.getByLabel('Meal name').fill(name);
    await page.getByRole('button', { name: 'Add meal' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();
  }

  // Today's breakfast picker (see mealplan-assignment.spec.ts for why it is the first textbox).
  const picker = page.locator('tbody tr').first().getByRole('textbox').first();
  const options = page.getByRole('button', { name: prefix });

  // Plan the meal that is not first in the open list, so a search that wrongly shows the whole list
  // would put the other meal on top.
  await picker.click();
  await expect(options).toHaveCount(2);
  const listed = (await options.allTextContents()).map((text) => text.trim());
  const planned = mealNames.find((name) => listed[1].includes(name));

  if (!planned) {
    throw new Error(`Could not tell which meal is second in the list: ${listed.join(' | ')}`);
  }

  const [assignResponse] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === 'PUT' && /\/mealplans\/children\/[^/]+\/plan\?/.test(res.url()),
    ),
    page.getByRole('button', { name: planned }).click(),
  ]);

  expect(assignResponse.ok()).toBe(true);
  await expect(picker).toHaveValue(new RegExp(planned));

  // Open the list and close it again: the field shows the label with its text selected. End puts
  // the caret after the name, so Backspace removes only its last character. The search is what is
  // left of the name, and the list offers the planned meal.
  await picker.click();
  await page.keyboard.press('Escape');
  await expect(options).toHaveCount(0);
  await expect(picker).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');

  await expect(picker).toHaveValue(planned.slice(0, -1));
  await expect(page.getByRole('button', { name: planned })).toBeVisible();

  // Emptying the field is not a choice: Enter keeps the planned meal, and so does closing the list.
  let unplanned = false;
  page.on('request', (req) => {
    unplanned ||= req.method() === 'PUT' && /\/mealplans\/children\/[^/]+\/plan\?/.test(req.url());
  });

  await page.keyboard.press('Escape');
  await expect(options).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');
  await expect(picker).toHaveValue('');
  await expect(options).toHaveCount(2);
  await page.keyboard.press('Enter');

  await expect(options).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(options).toHaveCount(0);
  await expect(picker).toHaveValue(new RegExp(planned));
  expect(unplanned).toBe(false);
});

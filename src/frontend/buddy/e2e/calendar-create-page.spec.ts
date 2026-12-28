import { expect, test } from './support/auth-fixture';
import {
  addCalendarItem,
  createCalendar,
  createGroup,
  openNewCalendarItemPage,
  uniqueName,
} from './support/guardian-data';

// Creating a task or event happens on its own page (/guardian/calendar/new), reached from the
// calendar page's "New task or event" button. A disposable guardian keeps the new calendar the
// only one the page lists.
test.describe('calendar create page', () => {
  test('the button opens the page and the calendar page no longer holds the form', async ({
    page,
    loginAs,
    newGuardian,
  }) => {
    await loginAs(await newGuardian());
    const calendarName = await createCalendar(page, await createGroup(page));

    await page.goto('/guardian/calendar');
    await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
    await expect(page.locator('#itemCalendar')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add to calendar' })).toHaveCount(0);

    await openNewCalendarItemPage(page, calendarName);
    await expect(page).toHaveURL(/\/guardian\/calendar\/new/);
  });

  test('Month, New, Save returns to the same month', async ({ page, loginAs, newGuardian }) => {
    await loginAs(await newGuardian());
    const calendarName = await createCalendar(page, await createGroup(page));
    const title = uniqueName('E2E Month');

    await page.goto('/guardian/calendar');
    await page.getByRole('button', { name: 'Month', exact: true }).click();
    // The view and period reach the URL just after the click, so wait for each change.
    await expect(page).toHaveURL(/view=month/);
    const currentMonthUrl = page.url();
    await page.getByRole('button', { name: 'Next month' }).click();
    await expect(page).not.toHaveURL(currentMonthUrl);
    const monthUrl = page.url();

    await page.getByRole('link', { name: 'New task or event' }).click();
    await expect(page).toHaveURL(/\/guardian\/calendar\/new/);
    await page.locator('#itemCalendar').selectOption({ label: calendarName });
    await page.getByLabel('Title').fill(title);
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    await expect(page).toHaveURL(monthUrl);
    await expect(page.getByRole('button', { name: 'Month', exact: true })).toBeVisible();
  });

  test('Save and add another stays on the page, confirms and keeps the date', async ({
    page,
    loginAs,
    newGuardian,
  }) => {
    await loginAs(await newGuardian());
    const calendarName = await createCalendar(page, await createGroup(page));
    const first = uniqueName('E2E First');
    const second = uniqueName('E2E Second');

    await openNewCalendarItemPage(page, calendarName);
    await page.getByRole('radio', { name: 'Task', exact: true }).click();
    await page.getByLabel('Title').fill(first);
    // Not the default date, so a reset to it would show. Still inside the week the calendar shows.
    const dueDate = page.getByLabel('Due date');
    const date = new Date(`${await dueDate.inputValue()}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 3);
    const keptDate = date.toISOString().slice(0, 10);
    await dueDate.fill(keptDate);
    await page.getByRole('button', { name: 'Save and add another' }).click();

    await expect(page.getByRole('status')).toContainText(`Added "${first}".`);
    await expect(page).toHaveURL(/\/guardian\/calendar\/new/);
    await expect(page.getByLabel('Title')).toHaveValue('');
    await expect(page.getByRole('radio', { name: 'Task', exact: true })).toBeChecked();
    await expect(dueDate).toHaveValue(keptDate);

    await page.getByLabel('Title').fill(second);
    await expect(page.getByRole('status')).toHaveCount(0);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
    await expect(page.getByText(first, { exact: true })).toBeVisible();
    await expect(page.getByText(second, { exact: true })).toBeVisible();
  });

  test('Cancel returns to the calendar without creating anything', async ({
    page,
    loginAs,
    newGuardian,
  }) => {
    await loginAs(await newGuardian());
    const calendarName = await createCalendar(page, await createGroup(page));
    const title = uniqueName('E2E Cancelled');

    await openNewCalendarItemPage(page, calendarName);
    await page.getByLabel('Title').fill(title);
    await page.getByRole('button', { name: 'Cancel' }).click();

    await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
    await expect(page.getByText(title, { exact: true })).toHaveCount(0);
  });

  test('on a phone the + button sits above the tab bar and desktop shows the toolbar link', async ({
    page,
    loginAs,
    newGuardian,
  }) => {
    await loginAs(await newGuardian());
    const calendarName = await createCalendar(page, await createGroup(page));

    // A daily item fills all seven days, so the agenda scrolls and its last row has to clear the button.
    const title = await addCalendarItem(page, {
      calendarName,
      fillExtra: async (p) => {
        await p.getByLabel('Repeat').selectOption({ label: 'Daily' });
      },
    });
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto('/guardian/calendar');
    await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();

    const fab = page.getByRole('link', { name: 'New task or event' });
    await expect(fab).toBeVisible();
    const tabBar = page.locator('app-tab-bar nav');
    await expect(tabBar).toBeVisible();
    const fabBox = await fab.boundingBox();
    const tabBox = await tabBar.boundingBox();
    expect(fabBox!.y + fabBox!.height).toBeLessThanOrEqual(tabBox!.y);

    // After scrolling to the end, the button hasn't moved and the last row ends above it.
    const lastRow = page.getByRole('listitem').filter({ hasText: title }).last();
    await expect(lastRow).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect(await fab.boundingBox()).toEqual(fabBox);
    const rowBox = await lastRow.boundingBox();
    expect(rowBox!.y + rowBox!.height).toBeLessThanOrEqual(fabBox!.y);

    // Going through the + button still creates an item.
    await fab.click();
    await expect(page.locator('#itemCalendar')).toContainText(calendarName);

    // Desktop width: the toolbar link, not the floating button (only one link is visible).
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/guardian/calendar');
    await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
    await expect(tabBar).toBeHidden();
    await expect(page.getByRole('link', { name: 'New task or event' })).toHaveCount(1);
    await expect(page.getByRole('link', { name: 'New task or event' })).toBeVisible();
  });
});

import type { Page } from '@playwright/test';

import { SEEDED_USERS, expect, test } from './support/auth-fixture';
import { createCalendar, createGroup, uniqueName } from './support/guardian-data';
import { getAccessToken } from './support/keycloak-client';
import { readRuntimeConfig } from './support/runtime-config';

type CalendarRoleName = 'Owner' | 'Contributor' | 'Viewer';

const SUBSCRIBE_LINK_NAME = 'Subscribe to your calendars in Manage calendars';

// Follows the one link on the calendar page and checks the fragment landing: the Manage calendars
// heading is in the viewport, focused, and not hidden under the sticky header. Used for every role
// because the link and the panel behind it are the same for all of them.
async function followSubscribeLinkToManageCalendars(page: Page): Promise<void> {
  await page.goto('/guardian/calendar');
  const link = page.getByRole('link', { name: SUBSCRIBE_LINK_NAME });
  // One link for all calendars, not one Subscribe control per calendar.
  await expect(link).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Subscribe to / })).toHaveCount(0);
  await link.click();

  await expect(page).toHaveURL(/\/guardian\/admin#manage-calendars$/);
  const heading = page.locator('#manage-calendars');
  await expect(heading).toBeInViewport();
  await expect(heading).toBeFocused();

  const headerBox = (await page.locator('header').first().boundingBox())!;
  const headerBottom = headerBox.y + headerBox.height;
  await expect
    .poll(async () => (await heading.boundingBox())!.y, { message: 'heading under sticky header' })
    .toBeGreaterThanOrEqual(headerBottom);
}

// Sets what role the group's Admin members get on the group's calendars, as the group owner
// (alice). Idempotent: the full-replace policy is only written when it differs, so a rerun against
// the persistent dev database, or two tests asking for the same role, change nothing. Call it
// before the member joins so the role applies from the first request.
async function setMemberCalendarRole(
  page: Page,
  groupName: string,
  role: CalendarRoleName,
): Promise<void> {
  const { apiBaseUrl } = readRuntimeConfig();
  const { accessToken } = await getAccessToken(
    SEEDED_USERS.alice.username,
    SEEDED_USERS.alice.password,
  );
  const headers = { Authorization: `Bearer ${accessToken}` };

  const groups = (await (await page.request.get(`${apiBaseUrl}/groups`, { headers })).json()) as {
    id: string;
    name: string;
  }[];
  const groupId = groups.find((g) => g.name === groupName)!.id;

  const group = (await (
    await page.request.get(`${apiBaseUrl}/groups/${groupId}`, { headers })
  ).json()) as { calendarPermissionPolicy: Record<string, CalendarRoleName> };
  if (group.calendarPermissionPolicy['Admin'] === role) {
    return;
  }

  const response = await page.request.put(
    `${apiBaseUrl}/groups/${groupId}/calendar-permission-policy`,
    { headers, data: { policy: { ...group.calendarPermissionPolicy, Admin: role } } },
  );
  expect(response.ok()).toBe(true);
}

// Alice owns a group and calendar; carol joins as an Admin, which maps to `role` on the calendar.
// Group members and tasks are set up through the API (the invite and assign UIs have their own
// specs); the subscribe flow itself runs through the real UI.
async function setUpSharedCalendar(
  page: Page,
  loginAs: (user: typeof SEEDED_USERS.alice) => Promise<void>,
  role: CalendarRoleName,
) {
  const { apiBaseUrl } = readRuntimeConfig();
  const bearer = async (user: { username: string; password: string }) => ({
    Authorization: `Bearer ${(await getAccessToken(user.username, user.password)).accessToken}`,
  });
  const aliceHeaders = await bearer(SEEDED_USERS.alice);
  const carolHeaders = await bearer(SEEDED_USERS.carol);

  const carolMe = (await (
    await page.request.get(`${apiBaseUrl}/users/me`, { headers: carolHeaders })
  ).json()) as { id: string; email: { value: string } };
  const aliceMe = (await (
    await page.request.get(`${apiBaseUrl}/users/me`, { headers: aliceHeaders })
  ).json()) as { id: string };

  await loginAs(SEEDED_USERS.alice);
  const groupName = await createGroup(page, 'E2eIcalGroup');
  const calendarName = await createCalendar(page, groupName);
  await setMemberCalendarRole(page, groupName, role);

  const groups = (await (
    await page.request.get(`${apiBaseUrl}/groups`, { headers: aliceHeaders })
  ).json()) as { id: string; name: string }[];
  const groupId = groups.find((g) => g.name === groupName)!.id;
  const calendars = (await (
    await page.request.get(`${apiBaseUrl}/calendars`, { headers: aliceHeaders })
  ).json()) as { id: string; name: string }[];
  const calendarId = calendars.find((c) => c.name === calendarName)!.id;

  const inviteResponse = await page.request.post(`${apiBaseUrl}/groups/${groupId}/invites`, {
    headers: aliceHeaders,
    data: { email: carolMe.email.value, role: 'Admin' },
  });
  expect(inviteResponse.ok()).toBe(true);
  const { inviteUrl } = (await inviteResponse.json()) as { inviteUrl: string };
  const inviteToken = inviteUrl.split('/').filter(Boolean).pop()!;
  const acceptResponse = await page.request.post(`${apiBaseUrl}/invites/${inviteToken}/accept`, {
    headers: carolHeaders,
  });
  expect(acceptResponse.ok()).toBe(true);

  const dueDate = {
    date: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10),
    time: '09:00:00',
  };
  const createTask = async (title: string, assignedTo: string | null) => {
    const response = await page.request.post(`${apiBaseUrl}/calendars/${calendarId}/items`, {
      headers: aliceHeaders,
      data: {
        title,
        color: '#10b981',
        schedule: { kind: 1, dueDate, isAllDay: false, assignedTo },
        recurrence: null,
      },
    });
    expect(response.ok()).toBe(true);
  };
  const aliceTask = uniqueName('E2E AliceTask');
  const carolTask = uniqueName('E2E CarolTask');
  const openTask = uniqueName('E2E OpenTask');
  await createTask(aliceTask, aliceMe.id);
  await createTask(carolTask, carolMe.id);
  await createTask(openTask, null);

  return { calendarName, aliceTask, carolTask, openTask };
}

// Carol subscribes in Manage calendars, copies the link, then revokes it. The feed holds every
// event plus the tasks assigned to her and the unassigned ones -- never another member's tasks.
async function subscribeAsCarolAndExpectMineAndUnassigned(
  page: Page,
  context: import('@playwright/test').BrowserContext,
  loginAs: (user: typeof SEEDED_USERS.carol) => Promise<void>,
  setup: Awaited<ReturnType<typeof setUpSharedCalendar>>,
): Promise<void> {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await loginAs(SEEDED_USERS.carol);
  await followSubscribeLinkToManageCalendars(page);

  const calendarRow = page
    .locator('app-manage-calendars')
    .locator('li', { hasText: setup.calendarName });
  // A member who is not the owner sees no owner-only controls, only Subscribe.
  await expect(calendarRow.getByRole('button', { name: 'Move to group' })).toHaveCount(0);
  await calendarRow.getByRole('button', { name: 'Subscribe' }).click();
  await expect(calendarRow.getByText('Your link shows all events', { exact: false })).toBeVisible();

  const [createResponse] = await Promise.all([
    page.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/ical-tokens'),
    ),
    calendarRow.getByRole('button', { name: 'Generate new link' }).click(),
  ]);
  expect(createResponse.ok()).toBe(true);
  expect(createResponse.request().postDataJSON()).toEqual({ kind: 'MineAndUnassigned' });

  const feedUrl = (await calendarRow.locator('span.font-mono').first().textContent())?.trim();
  expect(feedUrl).toBeTruthy();

  await calendarRow.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(calendarRow.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(feedUrl);

  const feedResponse = await page.request.get(feedUrl!);
  expect(feedResponse.ok()).toBe(true);
  const feed = await feedResponse.text();
  expect(feed).toContain(setup.carolTask);
  expect(feed).toContain(setup.openTask);
  expect(feed).not.toContain(setup.aliceTask);

  // Revoke: the link stops working.
  const [revokeResponse] = await Promise.all([
    page.waitForResponse(
      (res) => res.request().method() === 'DELETE' && res.url().includes('/ical-tokens/'),
    ),
    calendarRow.getByRole('button', { name: 'Revoke' }).click(),
  ]);
  expect(revokeResponse.ok()).toBe(true);
  await expect(
    calendarRow.getByText('You have no subscription links of your own for this calendar yet.', {
      exact: true,
    }),
  ).toBeVisible();
  expect((await page.request.get(feedUrl!)).status()).toBe(404);
}

// Covers two ManageCalendars flows beyond plain creation: generating/revoking an iCal
// subscription link (GetIcalFeedEndpoint, AllowAnonymous -- the token itself is the secret), and
// "moving" a calendar to a different group (CalendarsService.transferToGroup). That move *is* a
// real, separate UI action here ("Move to group"/ManageCalendars.confirmMove) distinct from
// creating a calendar under a group directly -- there's no separate "personal calendar" to
// transfer *from* (CreateCalendarRequest.groupId is always required), but transferring an
// *already-existing group-owned* calendar to a *different* group it's own real flow, so this spec
// exercises it as the closest equivalent to "transfer a calendar to a group".
test('guardian generates and revokes an iCal subscription link, then moves the calendar to another group', async ({
  page,
  loginAs,
}) => {
  await loginAs(SEEDED_USERS.alice);

  const groupAName = await createGroup(page, 'E2eGroupA');
  const calendarName = await createCalendar(page, groupAName);

  // The owner reaches the same panel through the one link on the calendar page.
  await followSubscribeLinkToManageCalendars(page);

  const section = page.locator('app-manage-calendars');
  const calendarRow = section.locator('li', { hasText: calendarName });

  await calendarRow.getByRole('button', { name: 'Subscribe' }).click();

  const [createResponse] = await Promise.all([
    page.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/ical-tokens'),
    ),
    calendarRow.getByRole('button', { name: 'Generate new link' }).click(),
  ]);
  expect(createResponse.ok()).toBe(true);

  const feedUrl = (await calendarRow.locator('span.font-mono').textContent())?.trim();
  expect(feedUrl).toBeTruthy();

  const feedResponse = await page.request.get(feedUrl!);
  expect(feedResponse.ok()).toBe(true);
  expect(feedResponse.headers()['content-type']).toContain('text/calendar');
  expect(await feedResponse.text()).toContain('BEGIN:VCALENDAR');

  // Revoke it, then confirm the same URL no longer resolves.
  const [revokeResponse] = await Promise.all([
    page.waitForResponse(
      (res) => res.request().method() === 'DELETE' && res.url().includes('/ical-tokens/'),
    ),
    calendarRow.getByRole('button', { name: 'Revoke' }).click(),
  ]);
  expect(revokeResponse.ok()).toBe(true);
  await expect(
    calendarRow.getByText('You have no subscription links of your own for this calendar yet.', {
      exact: true,
    }),
  ).toBeVisible();

  const revokedFeedResponse = await page.request.get(feedUrl!);
  expect(revokedFeedResponse.status()).toBe(404);

  // Move ("transfer") the calendar to a second group.
  const groupBName = await createGroup(page, 'E2eGroupB');

  // ManageCalendars.loadManageableGroups only ever runs from ngOnInit (see manage-calendars.ts's
  // own comment on createCalendar/createGroup above) -- createGroup's own page.goto('/guardian/admin')
  // reloaded the page and re-fetched that dropdown *before* group B existed yet, so it still
  // wouldn't be offered as a move target without reloading again now that it does.
  await page.reload();

  const calendarRowAfterNav = section.locator('li', { hasText: calendarName });
  await calendarRowAfterNav.getByRole('button', { name: 'Move to group' }).click();
  await calendarRowAfterNav.getByLabel('Choose a group').selectOption({ label: groupBName });

  const [moveResponse] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === 'PUT' && /\/calendars\/[^/]+\/group\/[^/]+$/.test(res.url()),
    ),
    calendarRowAfterNav.getByRole('button', { name: 'Move', exact: true }).click(),
  ]);
  expect(moveResponse.ok()).toBe(true);

  await page.reload();

  // ManageCalendars has no per-group calendar list to check "this calendar is now under group B"
  // against directly (listMyCalendars() is a flat, ungrouped list for the caller) -- the PUT
  // response above is the authoritative confirmation the transfer succeeded server-side. This
  // just confirms the calendar itself is still intact and alice (who manages both groups) still
  // owns it afterward, rather than the move having silently broken access to it.
  const calendarRowAfterMove = section.locator('li', { hasText: calendarName });
  await expect(calendarRowAfterMove).toBeVisible();
  await expect(calendarRowAfterMove.getByRole('button', { name: 'Move to group' })).toBeVisible();
});

// A Contributor can't pick "Everything": their Subscribe link is always "Mine + unassigned", so the
// feed they paste into a calendar app leaves out tasks assigned to other members. The subscribe flow
// runs through the real UI as the Contributor, from the one link on the calendar page.
test('a Contributor subscribes with Mine + unassigned and the feed leaves out a task assigned to someone else', async ({
  page,
  context,
  loginAs,
}) => {
  const setup = await setUpSharedCalendar(page, loginAs, 'Contributor');
  await subscribeAsCarolAndExpectMineAndUnassigned(page, context, loginAs, setup);
});

// A Viewer sees the same Subscribe panel as a Contributor: read-only members still get a calendar
// feed. Same assertions, with the group's Admin role mapped to Viewer before carol joins.
test('a Viewer subscribes with Mine + unassigned and the feed leaves out a task assigned to someone else', async ({
  page,
  context,
  loginAs,
}) => {
  const setup = await setUpSharedCalendar(page, loginAs, 'Viewer');
  await loginAs(SEEDED_USERS.carol);
  await page.goto('/guardian/admin');
  await expect(
    page
      .locator('app-manage-calendars')
      .locator('li', { hasText: setup.calendarName })
      .getByText('Viewer', { exact: true }),
  ).toBeVisible();
  await subscribeAsCarolAndExpectMineAndUnassigned(page, context, loginAs, setup);
});

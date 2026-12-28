import { type APIRequestContext, request } from '@playwright/test';

import {
  MEALIE_URL,
  ensureMealieFamily,
  ensureRecipe,
  ensureShoppingList,
} from '../e2e/support/mealie-client';
import type { DemoFamily } from './pages';

// Seeds the "Holm" demo family that the documentation screenshots show: two guardians (Sara, and
// Jonas as the children's other parent) with two children (Emil, Ida), a family group and
// calendar, tasks, meals, medicine, pickups, night duty, work locations, progress goals and a
// print template. Everything goes through the real API as Sara (Jonas only joins), so the
// screenshots show what a guardian would actually see.
//
// The demo accounts are fixed usernames (DEMO_USERNAMES) that never collide with the seeded
// alice/bob/carol accounts the e2e specs rely on. Every run first removes the previous run's demo
// family (resetDemoFamily) and then builds it fresh, so dates stay relative to today and repeated
// runs don't pile up data.

export const KEYCLOAK_URL = process.env['KEYCLOAK_URL'] ?? 'http://keycloak:8080';
export const API_URL = process.env['BUDDY_API_URL'] ?? 'https://localhost:7076';
const REALM = 'buddy';
const CLIENT_ID = 'buddy-frontend';
export const TIME_ZONE = 'Europe/Copenhagen';

// Local-dev-only credentials: the Keycloak master bootstrap admin from .devcontainer/.env (the
// same one e2e/support/keycloak-admin-client.ts uses) and a fixed password for the demo users.
const MASTER_ADMIN = { username: 'admin', password: 'admin' };
export const DEMO_PASSWORD = 'demo-screenshots-pw';

export const DEMO_USERNAMES = {
  guardian: 'demo.sara',
  // Emil and Ida's other parent, so night duty and pickups show a Mom/Dad rhythm.
  coGuardian: 'demo.jonas',
  child: 'demo.emil',
  sibling: 'demo.ida',
} as const;

interface Named {
  id: string;
}

interface TaskTemplateDto extends Named {
  subtasks: Named[];
}

// ---- Dates -------------------------------------------------------------------------------------

// The demo calendar is frozen at DEMO_NOW so a regenerated screenshot never depends on the day it
// ran. Every "today"-relative value below derives from it; the clock-check guard
// (task docs:screenshots:clock-check) fails on a real-clock read anywhere in this folder.
export const DEMO_NOW = new Date('2026-11-11T10:30:00+01:00');

/** The calendar day (YYYY-MM-DD) of an instant in the demo family's time zone. */
export function demoDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

// A demo calendar day is carried as a Date at 12:00 UTC of that day, so day arithmetic and the
// UTC getters never cross a DST change or a day boundary.
const calendarDay = (iso: string) => new Date(`${iso}T12:00:00Z`);

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

const today = calendarDay(demoDate(DEMO_NOW));
// Monday of the current week (getUTCDay: 0 = Sunday).
const monday = addDays(today, -((today.getUTCDay() + 6) % 7));
const mondayIso = isoDate(monday);
const todayIso = isoDate(today);
const inDays = (days: number) => isoDate(addDays(today, days));
// Three weeks from this week's Monday: covers the pages that show the next seven days and the
// print sheet, which opens on next week.
const planDays = Array.from({ length: 21 }, (_, i) => addDays(monday, i));
const isWeekday = (date: Date) => date.getUTCDay() >= 1 && date.getUTCDay() <= 5;
const weekdayOf = (iso: string) => calendarDay(iso).getUTCDay();
const nextWeekday = (weekday: number) => inDays((weekday - today.getUTCDay() + 7) % 7);

// ---- Keycloak ----------------------------------------------------------------------------------

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  expires_in: number;
}

async function requestToken(
  username: string,
  password: string,
  realm = REALM,
  clientId = CLIENT_ID,
): Promise<TokenResponse> {
  const response = await fetch(`${KEYCLOAK_URL}/realms/${realm}/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'password',
      client_id: clientId,
      username,
      password,
      scope: 'openid profile email',
    }),
  });

  if (!response.ok) {
    throw new Error(`Token request for '${username}' failed: ${response.status}`);
  }

  return (await response.json()) as TokenResponse;
}

// The TokenSet the app keeps in sessionStorage['buddy_keycloak_tokens'] (src/app/core/token-storage.ts),
// minted by direct grant: the same fast path as the e2e loginAs fixture.
export async function browserTokenSet(username: string, password: string) {
  const body = await requestToken(username, password);

  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? null,
    idToken: body.id_token ?? null,
    expiresAt: Date.now() + body.expires_in * 1000, // clock-check: allow (token expiry, not page content)
  };
}

async function keycloakAdmin(path: string, init: RequestInit = {}): Promise<Response> {
  const { access_token: token } = await requestToken(
    MASTER_ADMIN.username,
    MASTER_ADMIN.password,
    'master',
    'admin-cli',
  );
  return fetch(`${KEYCLOAK_URL}/admin/realms/${REALM}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...init.headers,
    },
  });
}

async function findKeycloakUserId(username: string): Promise<string | null> {
  const response = await keycloakAdmin(
    `/users?username=${encodeURIComponent(username)}&exact=true`,
  );
  const users = (await response.json()) as { id: string }[];
  return users[0]?.id ?? null;
}

const CO_GUARDIAN_EMAIL = 'jonas.holm@buddy.test';

async function createGuardianIdentity(
  username: string = DEMO_USERNAMES.guardian,
  email = 'sara.holm@buddy.test',
  firstName = 'Sara',
): Promise<void> {
  const response = await keycloakAdmin('/users', {
    method: 'POST',
    body: JSON.stringify({
      username,
      email,
      emailVerified: true,
      enabled: true,
      firstName,
      lastName: 'Holm',
      // Without it Buddy turns the account away (the buddy-guardian Keycloak group).
      groups: ['/buddy-guardian'],
      credentials: [{ type: 'password', value: DEMO_PASSWORD, temporary: false }],
    }),
  });

  if (!response.ok) {
    throw new Error(`Creating Keycloak user ${username} failed: ${response.status}`);
  }
}

// CreateChild gives a child a temporary password with a pending UPDATE_PASSWORD action, which the
// direct-grant login can't complete. Swap it for a permanent one so the child pages can be shown;
// a non-temporary reset also drops UPDATE_PASSWORD. No user PUT: under Keycloak's user profile a
// partial PUT blanks firstName/lastName, and VERIFY_PROFILE then rejects the direct grant.
async function makeChildLoginUsable(username: string): Promise<void> {
  const id = await findKeycloakUserId(username);

  if (!id) {
    throw new Error(`Keycloak user ${username} not found after CreateChild`);
  }

  await keycloakAdmin(`/users/${id}/reset-password`, {
    method: 'PUT',
    body: JSON.stringify({ type: 'password', value: DEMO_PASSWORD, temporary: false }),
  });
}

// ---- API ---------------------------------------------------------------------------------------

class Api {
  private constructor(
    private readonly context: APIRequestContext,
    private readonly token: string,
  ) {}

  static async as(username: string, password: string): Promise<Api> {
    const context = await request.newContext({ baseURL: API_URL, ignoreHTTPSErrors: true });
    return new Api(context, (await requestToken(username, password)).access_token);
  }

  async send<T>(method: string, path: string, data?: unknown): Promise<T> {
    const response = await this.context.fetch(path, {
      method,
      data,
      headers: {
        Authorization: `Bearer ${this.token}`,
        ...(method === 'POST' ? { 'Idempotency-Key': crypto.randomUUID() } : {}),
      },
    });

    if (!response.ok()) {
      throw new Error(`${method} ${path} failed: ${response.status()} ${await response.text()}`);
    }

    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  get = <T>(path: string) => this.send<T>('GET', path);
  post = <T>(path: string, data?: unknown) => this.send<T>('POST', path, data);
  put = <T>(path: string, data?: unknown) => this.send<T>('PUT', path, data);
  patch = <T>(path: string, data?: unknown) => this.send<T>('PATCH', path, data);
  delete = <T>(path: string) => this.send<T>('DELETE', path);

  dispose = () => this.context.dispose();
}

// Optional extras (a completed task, a taken dose, invites) only make the screenshots richer, so a
// failure there is logged rather than failing the whole run.
function warn(error: unknown): void {
  console.warn(`[demo seed] ${error instanceof Error ? error.message : String(error)}`);
}

// ---- Mailpit -----------------------------------------------------------------------------------

const MAILPIT_URL = process.env['MAILPIT_BASE_URL'] ?? 'http://mailpit:8025';

// Invite links look like <FrontendBaseUrl>/invite/<token> or /guardian-invite/<token>. Returns
// null rather than failing: the invite pages are a nice-to-have in the screenshot set.
async function inviteTokenFromMail(to: string, pathSegment: string): Promise<string | null> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const search = await fetch(
      `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`,
    ).catch(() => null);
    const messages = search?.ok
      ? ((await search.json()) as { messages: { ID: string }[] }).messages
      : [];

    for (const { ID } of messages) {
      const message = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${ID}`)).json()) as {
        Text: string;
      };
      const match = new RegExp(`/${pathSegment}/([A-Za-z0-9_-]+)`).exec(message.Text);

      if (match) {
        return match[1];
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  return null;
}

async function deleteMail(to: string): Promise<void> {
  await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`, {
    method: 'DELETE',
  }).catch(() => undefined);
}

// ---- Reset -------------------------------------------------------------------------------------

// Jonas's backend account and his links to the children, best effort.
async function resetCoGuardian(): Promise<void> {
  if (!(await findKeycloakUserId(DEMO_USERNAMES.coGuardian))) {
    return;
  }

  const api = await Api.as(DEMO_USERNAMES.coGuardian, DEMO_PASSWORD).catch(() => null);

  if (api) {
    try {
      for (const child of await api.get<Named[]>('/users/me/children')) {
        await api.delete(`/users/me/children/${child.id}/guardian-link`).catch(warn);
      }

      await api.delete('/users/me').catch(warn);
    } finally {
      await api.dispose();
    }
  }
}

// Joins Jonas as the children's other parent: an invite per child, accepted from the mail.
async function addCoGuardian(api: Api, children: Named[]): Promise<Named> {
  await createGuardianIdentity(DEMO_USERNAMES.coGuardian, CO_GUARDIAN_EMAIL, 'Jonas');
  const jonas = await Api.as(DEMO_USERNAMES.coGuardian, DEMO_PASSWORD);

  try {
    const me = await jonas.get<Named>('/users/me');
    await jonas.patch('/users/me/name', { givenName: 'Jonas', familyName: 'Holm' });
    await jonas.patch('/users/me/calling-name', { callingName: 'Dad' });
    await jonas.patch('/users/me/timezone', { timeZoneId: TIME_ZONE });
    await jonas.patch('/users/me/language', { language: 'en' });

    for (const child of children) {
      await deleteMail(CO_GUARDIAN_EMAIL);
      await api.post(`/users/me/children/${child.id}/guardian-invites`, {
        email: CO_GUARDIAN_EMAIL,
        kind: 'Parent',
      });
      const token = await inviteTokenFromMail(CO_GUARDIAN_EMAIL, 'guardian-invite');

      if (!token) {
        throw new Error(`No guardian invite mail for ${CO_GUARDIAN_EMAIL}`);
      }

      await jonas.post(`/guardian-invites/${token}/accept`);
    }

    await deleteMail(CO_GUARDIAN_EMAIL);
    return me;
  } finally {
    await jonas.dispose();
  }
}

// Removes the previous run's demo family: Sara's groups (and with them their calendars), her
// and Jonas's links to the children, their backend accounts, and all the Keycloak identities.
export async function resetDemoFamily(): Promise<void> {
  await resetCoGuardian();

  if (await findKeycloakUserId(DEMO_USERNAMES.guardian)) {
    const api = await Api.as(DEMO_USERNAMES.guardian, DEMO_PASSWORD).catch(() => null);

    if (api) {
      try {
        // Provision the Buddy user first: a Keycloak account left behind by an interrupted run has
        // none, and every other endpoint answers 403 user_not_provisioned until it exists.
        await api.get('/users/me');

        for (const group of await api.get<Named[]>('/groups')) {
          await api.delete(`/groups/${group.id}`).catch(warn);
        }

        for (const child of await api.get<Named[]>('/users/me/children')) {
          await api.delete(`/users/me/children/${child.id}/guardian-link`).catch(warn);
        }

        await api.delete('/users/me').catch(warn);
      } finally {
        await api.dispose();
      }
    }
  }

  for (const username of Object.values(DEMO_USERNAMES)) {
    const id = await findKeycloakUserId(username);

    if (id) {
      await keycloakAdmin(`/users/${id}`, { method: 'DELETE' });
    }
  }

  await deleteMail('demo.invitee@buddy.test');
  await deleteMail('demo.coparent@buddy.test');
}

// ---- Seed --------------------------------------------------------------------------------------

export async function seedDemoFamily(): Promise<DemoFamily> {
  await resetDemoFamily();
  await createGuardianIdentity();

  const api = await Api.as(DEMO_USERNAMES.guardian, DEMO_PASSWORD);

  try {
    const me = await api.get<{ id: string }>('/users/me');
    await api.patch('/users/me/name', { givenName: 'Sara', familyName: 'Holm' });
    // What Emil and Ida call her: shown on their home pages and the printed week plan.
    await api.patch('/users/me/calling-name', { callingName: 'Mom' });
    await api.patch('/users/me/timezone', { timeZoneId: TIME_ZONE });
    await api.patch('/users/me/language', { language: 'en' });

    // Children ------------------------------------------------------------------------------
    const emil = await api.post<Named>('/users/me/children', {
      givenName: 'Emil',
      familyName: 'Holm',
      username: DEMO_USERNAMES.child,
      kind: 'Parent',
    });
    const ida = await api.post<Named>('/users/me/children', {
      givenName: 'Ida',
      familyName: 'Holm',
      username: DEMO_USERNAMES.sibling,
      kind: 'Parent',
    });
    await makeChildLoginUsable(DEMO_USERNAMES.child);
    const jonas = await addCoGuardian(api, [emil, ida]);

    for (const child of [emil, ida]) {
      await api.patch(`/users/me/children/${child.id}/timezone`, { timeZoneId: TIME_ZONE });
    }
    // Emil works in shorter homework chunks than the 15/5 default.
    await api.patch(`/users/me/children/${emil.id}/homework-chunks`, {
      focusMinutes: 10,
      breakMinutes: 3,
    });
    // A maths flash-card set Emil can play (/child/homework/flash-cards and the entry card on
    // /child/homework).
    const flashSet = await api.post<Named>('/flash-cards/sets', {
      name: 'Plus up to 20',
      kind: 'Math',
      math: { operation: 'Addition', limit: 20 },
    });
    await api.put(`/flash-cards/children/${emil.id}/sets/${flashSet.id}`, {
      tiers: [
        { cardCount: 5, stars: 1 },
        { cardCount: 10, stars: 2 },
      ],
    });
    // The built-in catalogue needs no seeding (the library lists it for everyone); Emil gets the whole-hours
    // clock set so the child page offers a clock card next to the maths set.
    const catalogue =
      await api.get<{ id: string; builtInKey: string | null }[]>('/flash-cards/sets');
    const clockSet = catalogue.find((set) => set.builtInKey === 'clock:1');
    if (clockSet) {
      await api.put(`/flash-cards/children/${emil.id}/sets/${clockSet.id}`, {
        tiers: [{ cardCount: 5, stars: 1 }],
      });
    }
    // Emil picked his own timer look and sound (/child/timer); Ida's sound is muted by Sara.
    try {
      const emilApi = await Api.as(DEMO_USERNAMES.child, DEMO_PASSWORD);
      await emilApi.patch('/users/me/timer-preferences', {
        shape: 'Disc',
        size: 'Large',
        color: 'Purple',
        showMinutes: true,
        chime: true,
        chimeSound: 'Xylophone',
        chimeOnHome: false,
      });
      await emilApi.dispose();
    } catch (error) {
      warn(error);
    }
    await api.patch(`/users/me/children/${ida.id}/chime`, { allowChime: false });

    // Group and calendars ------------------------------------------------------------------
    const group = await api.post<Named>('/groups', { name: 'Holm family' });
    await api.put(`/groups/${group.id}/children/${emil.id}`);
    await api.put(`/groups/${group.id}/children/${ida.id}`);

    const family = await api.post<Named>('/calendars', {
      name: 'Family',
      timeZoneId: TIME_ZONE,
      groupId: group.id,
      icon: '🏡',
    });
    const school = await api.post<Named>('/calendars', {
      name: 'School & activities',
      timeZoneId: TIME_ZONE,
      groupId: group.id,
      icon: '🎒',
    });
    // Sara's own subscription to the family calendar limited to her tasks, so manage calendars
    // shows a link with its "Mine + unassigned" kind label (docs/backend/analysis/calendar-ical-feed-mine-and-unassigned.md).
    await api.post(`/calendars/${family.id}/ical-tokens`, { kind: 'MineAndUnassigned' });

    const event = (
      calendarId: string,
      title: string,
      icon: string,
      color: string,
      date: string,
      start: string,
      end: string,
      recurrence: unknown = null,
    ) =>
      api.post<Named>(`/calendars/${calendarId}/items`, {
        title,
        icon,
        color,
        schedule: {
          kind: 0,
          startsAt: { date, time: start },
          endsAt: { date, time: end },
          isAllDay: false,
        },
        recurrence,
      });

    const weekly = { frequency: 'Weekly', intervalCount: 1, until: null };
    await event(
      school.id,
      'Football practice',
      '⚽',
      '#10b981',
      nextWeekday(2),
      '16:00:00',
      '17:30:00',
      weekly,
    );
    const swimming = await event(
      school.id,
      'Swimming',
      '🏊',
      '#0ea5e9',
      nextWeekday(4),
      '15:30:00',
      '16:30:00',
      weekly,
    );

    // This week's swimming is cancelled (docs/backend/analysis/skip-occurrences.md), so the agenda
    // shows a muted "Skipped" row with Restore. Optional, like the extras below.
    try {
      await api.patch(`/calendars/${school.id}/items/${swimming.id}/skip`, {
        date: nextWeekday(4),
        isSkipped: true,
      });
    } catch (error) {
      warn(error);
    }
    const dentist = await event(
      family.id,
      'Dentist – Emil',
      '🦷',
      '#f43f5e',
      todayIso,
      '14:00:00',
      '14:45:00',
    );
    // Alarms for subscribed calendar apps (docs/backend/analysis/calendar-item-alarms.md), so the
    // agenda row shows its bell. Optional, like the skip above.
    try {
      await api.patch(`/calendars/${family.id}/items/${dentist.id}/alarms`, {
        alarms: [-1440, -120],
      });
    } catch (error) {
      warn(error);
    }
    await event(family.id, 'Grandma visits', '👵', '#f59e0b', inDays(2), '11:00:00', '15:00:00');
    await event(
      school.id,
      'Parent–teacher meeting',
      '🏫',
      '#6366f1',
      inDays(4),
      '17:00:00',
      '18:00:00',
    );

    // Heads-up before changes (docs/backend/analysis/transition-warnings.md): on for Emil with the
    // suggested 15/5/1 and 30 minutes' notice before football (the kit), off for Ida, so the
    // settings page and manage-children show both. "Leave for school" at 07:20 today puts a
    // "10 minutes until" banner on the child pages captured at 07:10. Optional, like the subtask
    // completions below.
    try {
      await api.post(`/calendars/${family.id}/items`, {
        title: 'Leave for school',
        icon: '🚶',
        color: '#14b8a6',
        schedule: {
          kind: 0,
          startsAt: { date: todayIso, time: '07:20:00' },
          endsAt: { date: todayIso, time: '07:40:00' },
          isAllDay: false,
        },
        recurrence: null,
      });
      await api.put(`/transition-warnings/children/${emil.id}`, {
        enabled: true,
        leadMinutes: [15, 5, 1],
        kinds: ['Event', 'Task', 'DropOff', 'PickUp'],
        quietHours: { from: '21:00', to: '07:00' },
      });
      const football = (
        await api.get<(Named & { title: string })[]>(`/calendars/${school.id}/items`)
      ).find((item) => item.title === 'Football practice');
      if (football) {
        await api.put(`/transition-warnings/children/${emil.id}/items/${football.id}`, {
          leadMinutes: [30, 10],
        });
      }
    } catch (error) {
      warn(error);
    }

    // Task library and scheduled tasks ------------------------------------------------------
    const morning = await api.post<Named>(`/task-templates/children/${emil.id}`, {
      name: 'Morning routine',
      icon: '🌅',
      color: '#f97316',
    });
    // The routine steps use the bundled pictograms (docs/frontend/analysis/pictograms.md); the
    // templates keep their emoji, so the screenshots show both kinds of icon.
    let morningSubtasks: Named[] = [];
    for (const [title, icon, duration] of [
      ['Get dressed', 'pictogram:get-dressed', '00:05:00'],
      ['Eat breakfast', 'pictogram:eat-breakfast', '00:15:00'],
      ['Brush teeth', 'pictogram:brush-teeth', '00:03:00'],
      ['Pack school bag', 'pictogram:pack-school-bag', '00:05:00'],
    ]) {
      ({ subtasks: morningSubtasks } = await api.post<TaskTemplateDto>(
        `/task-templates/${morning.id}/subtasks`,
        { title, icon, duration },
      ));
    }

    const bedtime = await api.post<Named>(`/task-templates/children/${emil.id}`, {
      name: 'Bedtime',
      icon: '🌙',
      color: '#6366f1',
    });
    for (const [title, icon, duration] of [
      ['Bath', 'pictogram:bath', '00:15:00'],
      ['Pyjamas on', 'pictogram:pyjamas-on', '00:05:00'],
      ['Read a story', 'pictogram:read-story', '00:15:00'],
    ]) {
      await api.post(`/task-templates/${bedtime.id}/subtasks`, { title, icon, duration });
    }

    const daily = { frequency: 'Daily', intervalCount: 1, until: null };
    // From a week before this Monday, so yesterday always has a morning to complete (see below).
    const morningItem = await api.post<Named>(`/calendars/${family.id}/items/from-template`, {
      taskTemplateId: morning.id,
      startDate: isoDate(addDays(monday, -7)),
      startTime: '07:00:00',
      title: 'Morning routine',
      color: '#f97316',
      icon: '🌅',
      recurrence: daily,
      assignedTo: emil.id,
    });
    await api.post(`/calendars/${family.id}/items/from-template`, {
      taskTemplateId: bedtime.id,
      startDate: mondayIso,
      startTime: '19:30:00',
      title: 'Bedtime',
      color: '#6366f1',
      icon: '🌙',
      recurrence: daily,
      assignedTo: emil.id,
    });
    await api.post(`/calendars/${family.id}/items`, {
      title: 'Tidy your room',
      icon: 'pictogram:tidy-room',
      color: '#84cc16',
      schedule: {
        kind: 1,
        dueDate: { date: todayIso, time: '17:00:00' },
        isAllDay: false,
        assignedTo: emil.id,
      },
      recurrence: null,
    });

    // Mornings done so far this week and yesterday (template tasks complete per subtask), so Emil
    // has at least five stars even on a Monday. Today only "Get dressed" is ticked, so the child
    // pages (captured at 07:10) show the morning routine under way, with the visual timer on "Eat
    // breakfast".
    const morningsDone = new Set([
      inDays(-1),
      ...planDays.map(isoDate).filter((d) => d <= todayIso),
    ]);
    for (const date of morningsDone) {
      for (const subtask of date === todayIso ? morningSubtasks.slice(0, 1) : morningSubtasks) {
        await api
          .patch(
            `/calendars/${family.id}/items/${morningItem.id}/subtasks/${subtask.id}/completion`,
            {
              date,
              isCompleted: true,
            },
          )
          .catch(warn);
      }
    }

    // A packing list (docs/backend/analysis/packing-checklists.md): Emil's school bag, every
    // weekday at 07:45, shown the evening before from 17:00, with gym clothes on Tuesdays only.
    // Today's lunchbox is packed, and Emil has suggested a recorder for Fridays, so the child
    // card, the guardian's suggestion panel and the dashboard pill all have something to show.
    // After 17:00 on a weekday evening the dashboard's "Packing for tomorrow" card shows too.
    // Optional, like the subtask completions above.
    try {
      const schoolBag = await api.post<Named>(`/task-templates/children/${emil.id}`, {
        name: 'School bag',
        icon: '🎒',
        color: '#0ea5e9',
        kind: 'Checklist',
        eveningBeforeFrom: '17:00:00',
      });
      let bagItems: Named[] = [];
      for (const [title, weekdays] of [
        ['Lunchbox', null],
        ['Glasses', null],
        ['Gym clothes', ['Tuesday']],
      ] as const) {
        ({ subtasks: bagItems } = await api.post<TaskTemplateDto>(
          `/task-templates/${schoolBag.id}/subtasks`,
          { title, weekdays },
        ));
      }
      const bagItem = await api.post<Named>(`/calendars/${family.id}/items/from-template`, {
        taskTemplateId: schoolBag.id,
        startDate: mondayIso,
        startTime: '07:45:00',
        title: 'School bag',
        color: '#0ea5e9',
        icon: '🎒',
        recurrence: {
          ...daily,
          weekdays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        },
        assignedTo: emil.id,
      });
      await api
        .patch(
          `/calendars/${family.id}/items/${bagItem.id}/subtasks/${bagItems[0].id}/completion`,
          {
            date: todayIso,
            isCompleted: true,
          },
        )
        .catch(warn);
      const emilApi = await Api.as(DEMO_USERNAMES.child, DEMO_PASSWORD);
      await emilApi.post(`/task-templates/${schoolBag.id}/suggestions`, {
        title: 'Recorder',
        weekdays: ['Friday'],
      });
    } catch (error) {
      warn(error);
    }

    await api.put(`/progress/children/${emil.id}/goals`, {
      goalPosts: [
        { threshold: 5, icon: '🍦', label: 'Ice cream' },
        { threshold: 15, icon: '🎬', label: 'Cinema trip' },
        { threshold: 30, icon: '🧩', label: 'New Lego set' },
      ],
    });

    // Rewards: one already approved and one waiting, so both the child's page and the guardian's
    // show requests. Emil has at least five stars (yesterday's full morning and today's first
    // step), enough for both; the third is out of reach. Optional, like the subtask completions
    // above.
    try {
      const { rewards } = await api.put<{ rewards: Named[] }>(
        `/progress/children/${emil.id}/rewards`,
        {
          rewards: [
            { name: 'Extra screen time', icon: '📱', cost: 2 },
            { name: 'Choose Friday’s dinner', icon: '🍕', cost: 2 },
            { name: 'Cinema trip', icon: '🎬', cost: 50 },
          ],
        },
      );
      const emilApi = await Api.as(DEMO_USERNAMES.child, DEMO_PASSWORD);
      const approved = await emilApi.post<{ rewardRequests: Named[] }>(
        '/progress/me/reward-requests',
        { rewardId: rewards[0].id },
      );
      await api.post(
        `/progress/children/${emil.id}/reward-requests/${approved.rewardRequests[0].id}/approve`,
      );
      await emilApi.post('/progress/me/reward-requests', { rewardId: rewards[1].id });
      await emilApi.dispose();
    } catch (error: unknown) {
      warn(error);
    }

    // Meal plan -----------------------------------------------------------------------------
    const meals: Record<string, Named> = {};
    for (const [name, icon, color, description] of [
      ['Oatmeal with berries', '🥣', '#f59e0b', 'With a spoon of honey'],
      ['Rye bread sandwiches', '🥪', '#84cc16', null],
      ['Spaghetti bolognese', '🍝', '#f43f5e', 'Emil’s favourite'],
      ['Fish fingers & potatoes', '🐟', '#0ea5e9', null],
      ['Chicken tacos', '🌮', '#f97316', 'Taco Friday'],
      ['Apple and carrot sticks', '🍎', '#10b981', null],
    ] as const) {
      meals[name] = await api.post<Named>(`/mealplans/children/${emil.id}/meals`, {
        name,
        icon,
        color,
        description,
      });
    }
    // Eating-out meals: badged in the library and the plan, and skipped by the AI assistant.
    for (const [name, icon, color, eatingOut] of [
      ['Dinner at Grandma’s', '👵', '#ec4899', 'FriendsAndFamily'],
      ['Restaurant', '🍽️', '#8b5cf6', 'Restaurant'],
    ] as const) {
      meals[name] = await api.post<Named>(`/mealplans/children/${emil.id}/meals`, {
        name,
        icon,
        color,
        eatingOut,
      });
    }

    // Indexed by getUTCDay (0 = Sunday).
    const dinners = [
      'Spaghetti bolognese',
      'Fish fingers & potatoes',
      'Spaghetti bolognese',
      'Dinner at Grandma’s',
      'Spaghetti bolognese',
      'Chicken tacos',
      'Restaurant',
    ];
    // The meal plan also covers last week: the child's meal plan opens on the seven days before
    // today, which on a Monday lie entirely before planDays.
    const mealPlanDays = [
      ...Array.from({ length: 7 }, (_, i) => addDays(monday, i - 7)),
      ...planDays,
    ];
    for (const day of mealPlanDays) {
      const assign = (slot: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack', meal: string) =>
        api.put(`/mealplans/children/${emil.id}/plan?date=${isoDate(day)}&slot=${slot}`, {
          mealId: meals[meal].id,
          notes: null,
        });
      await assign('Breakfast', 'Oatmeal with berries');
      if (isWeekday(day)) await assign('Lunch', 'Rye bread sandwiches');
      await assign('Dinner', dinners[day.getUTCDay()]);
      await assign('Snack', 'Apple and carrot sticks');
    }

    // One earlier import, so the import page's history has a row to show.
    await api.post(`/mealplans/children/${emil.id}/imports`, {
      format: 'weekly-note',
      archiveSingleUse: true,
      entries: [
        'Spaghetti bolognese',
        'Fish fingers & potatoes',
        'Pancakes',
        'Chicken tacos',
        'Rye bread sandwiches',
        'Homemade pizza',
        'Spaghetti bolognese',
      ].map((meal, index) => ({
        date: `2025-03-0${index + 2}`,
        slot: 'Dinner',
        ...(meals[meal] ? { mealId: meals[meal].id } : { newMealName: meal }),
        notes: '',
      })),
    });

    // AI assistant: a fake key (storing one never calls the provider; the first key becomes the
    // active one) and the data-sharing acknowledgement, so the assistant page shows its start form
    // instead of the "add a key" prompt. Nothing here ever sends a chat message.
    await api.put(`/mealplans/children/${emil.id}/ai/providers/Anthropic/key`, {
      apiKey: 'sk-ant-demo-screenshots-not-a-real-key',
    });
    await api.put(`/mealplans/children/${emil.id}/ai/data-sharing-acknowledgement`);

    // Mealie (docs/backend/analysis/mealie-integration.md): the family's own Mealie, connected,
    // with two library meals linked to its recipes, so the admin card, the meal library's chips
    // and the planner's shopping button show. Best effort: without a running Mealie (MEALIE_URL,
    // `task dev:mealie`) those pages show their not-connected state.
    try {
      const mealie = await ensureMealieFamily('Holm', 'holm.buddy');
      const recipes = {
        'Spaghetti bolognese': await ensureRecipe(mealie, 'Spaghetti bolognese', [
          '500 g minced beef',
          '1 onion',
          '2 cans chopped tomatoes',
          '400 g spaghetti',
        ]),
        'Chicken tacos': await ensureRecipe(mealie, 'Chicken tacos', [
          '8 small tortillas',
          '400 g chicken breast',
          '1 avocado',
        ]),
      };
      await ensureShoppingList(mealie, 'Weekly shop');
      await api.put(`/mealplans/children/${emil.id}/mealie`, {
        baseUrl: MEALIE_URL,
        apiToken: mealie.apiToken,
      });
      for (const [meal, recipe] of Object.entries(recipes)) {
        await api.put(`/mealplans/children/${emil.id}/meals/${meals[meal].id}/recipe`, {
          recipeId: recipe.id,
        });
      }
    } catch (error: unknown) {
      warn(error);
    }

    // Medicine ------------------------------------------------------------------------------
    // Effect notes record the regimen active when a day is first rated, so the order matters:
    // baseline days before any schedule, three weeks on 10 mg, then the dosage goes up to 15 mg
    // for the last week -- giving the effects page three dose periods. Vitamin D is on the regimen
    // of the last two weeks but left out of the summary, so it doesn't split them
    // (docs/backend/analysis/medicine-effect-inclusion.md); melatonin is created afterwards.
    const logEffectNote = (back: number, body: object) =>
      api.put(`/medicines/children/${emil.id}/effect-notes/${inDays(-back)}`, body).catch(warn);
    for (const back of [34, 33, 32, 31, 30]) {
      await logEffectNote(back, {
        effects: [
          { area: 'Focus', level: back % 2 === 0 ? 'Poor' : 'Okay' },
          { area: 'Calm', level: 'Poor' },
        ],
        note: back === 34 ? 'Before medication: a baseline week for the doctor.' : '',
      });
    }
    const ritalinDetails = { name: 'Methylphenidate', icon: '💊', color: '#0ea5e9' };
    const ritalin = await api.post<Named>(`/medicines/children/${emil.id}/schedules`, {
      ...ritalinDetails,
      dosage: '10 mg',
      times: ['07:30:00', '12:00:00'],
      // From before the 10 mg weeks, so the feelings trend also has taken doses on the days it draws.
      startDate: inDays(-27),
      endDate: null,
    });
    // A second morning medicine at the same time, so the feelings trend shows two doses grouped.
    const vitaminD = await api.post<Named>(`/medicines/children/${emil.id}/schedules`, {
      name: 'Vitamin D',
      dosage: '1 tablet',
      icon: '☀️',
      color: '#f59e0b',
      times: ['07:30:00'],
      startDate: inDays(-13),
      endDate: null,
    });
    await api
      .put(`/medicines/children/${emil.id}/schedules/${vitaminD.id}/effect-inclusion`, {
        included: false,
      })
      .catch(warn);
    for (let back = 27; back >= 8; back--) {
      if (back % 7 === 3 || back % 7 === 4) {
        continue; // a few unrated days, as in real life
      }
      await logEffectNote(back, {
        effects: [
          { area: 'Focus', level: 'Okay' },
          { area: 'Calm', level: back % 3 === 0 ? 'Good' : 'Okay' },
        ],
        sideEffects: [{ kind: 'ReducedAppetite', severity: back % 2 === 0 ? 'Mild' : 'Moderate' }],
        woreOffAt: back % 2 === 0 ? '14:30:00' : '14:15:00',
      });
    }
    await api.patch(`/medicines/children/${emil.id}/schedules/${ritalin.id}/details`, {
      ...ritalinDetails,
      dosage: '15 mg',
    });
    for (let back = 7; back >= 1; back--) {
      await logEffectNote(back, {
        effects: [
          { area: 'Focus', level: 'Good' },
          { area: 'Calm', level: 'Good' },
          { area: 'Mood', level: back === 3 ? 'Okay' : 'Good' },
        ],
        sideEffects: [
          { kind: 'ReducedAppetite', severity: 'Moderate' },
          { kind: 'TroubleFallingAsleep', severity: back % 3 === 0 ? 'Mild' : 'None' },
        ],
        woreOffAt: '16:00:00',
        note: back === 2 ? 'School said he was great in maths, but he didn’t eat lunch.' : '',
      });
    }
    await api.post(`/medicines/children/${emil.id}/schedules`, {
      name: 'Melatonin',
      dosage: '3 mg',
      icon: '🌙',
      color: '#6366f1',
      times: ['19:00:00'],
      startDate: mondayIso,
      endDate: null,
    });
    // The morning doses for the past week, today included.
    for (let day = -6; day <= 0; day++) {
      for (const schedule of [ritalin, vitaminD]) {
        await api
          .put(
            `/medicines/children/${emil.id}/doses/${schedule.id}?date=${inDays(day)}&time=07:30:00`,
            { status: 'Taken' },
          )
          .catch(warn);
      }
    }

    // Sleep diary ---------------------------------------------------------------------------
    // Ten nights ending last night (the form opens on tonight, still blank), varied a little so
    // the history and the shared table read like a real fortnight.
    const nights = [
      { bed: '20:00', asleep: '20:30', wake: '06:30', wakeUps: [], total: 600, tired: false },
      {
        bed: '20:15',
        asleep: '21:00',
        wake: '06:45',
        wakeUps: [['02:10', 20]],
        total: 565,
        tired: false,
      },
      {
        bed: '20:00',
        asleep: '20:40',
        wake: '06:10',
        wakeUps: [
          ['03:30', 30],
          ['05:00', 10],
        ],
        total: 530,
        tired: true,
      },
      { bed: '19:45', asleep: '20:15', wake: '06:30', wakeUps: [], total: 615, tired: false },
      {
        bed: '20:30',
        asleep: '21:30',
        wake: '07:00',
        wakeUps: [['01:00', 15]],
        total: 555,
        tired: true,
      },
    ] as const;
    for (let back = 1; back <= 10; back++) {
      const night = nights[back % nights.length];
      await api.put(`/sleep-diary/children/${emil.id}/entries/${inDays(-back)}`, {
        routineStartTime: '19:00',
        ritualStartTime: '19:20',
        ritualEndTime: '19:50',
        bedTime: night.bed,
        fellAsleepTime: night.asleep,
        nightWakeUps: night.wakeUps.map(([startTime, durationMinutes]) => ({
          startTime,
          durationMinutes,
        })),
        morningWakeTime: night.wake,
        isTired: night.tired,
        naps: [],
        totalSleepMinutes: night.total,
        remarks: night.tired ? 'Took a long time to settle after the ritual.' : '',
      });
    }
    await api.put(`/sleep-diary/children/${emil.id}/hygiene-notes`, {
      notes: 'No screens after 18:30. Blackout curtains. Same bedtime song every night.',
    });
    const sleepShare = await api
      .post<{ token: string }>(`/sleep-diary/children/${emil.id}/share-links`, {
        expiresAt: null,
      })
      .catch((error: unknown) => {
        warn(error);
        return null;
      });

    // Feelings check-ins (docs/backend/analysis/feelings-check-in.md) -----------------------------
    // Two weeks of Sara's observations of Emil (green mornings, wound-up afternoons on school days,
    // a red Thursday, tired evenings now and then), reminder times, and a share link for a doctor.
    // Emil hasn't checked in himself today, so his home page (fixed at 07:10) shows the 07:00
    // reminder open. Ida's buttons are faces only, and she has checked in herself today, so the
    // dashboard shows both a child's own check-in and an observation.
    const feelingsShare = await (async () => {
      try {
        for (let back = 13; back >= 1; back--) {
          const date = inDays(-back);
          const weekday = weekdayOf(date);
          const schoolDay = weekday >= 1 && weekday <= 5;
          const log = (zone: string, time: string, tags: string[] = [], note = '') =>
            api.post(`/feelings/children/${emil.id}/check-ins`, { zone, tags, note, date, time });

          await log('Green', schoolDay ? '07:40' : '09:15', back % 3 === 0 ? ['Calm'] : []);
          if (schoolDay && weekday === 4) {
            await log('Red', '16:10', ['Overwhelmed', 'School'], 'Meltdown after the bus home.');
          } else if (schoolDay) {
            await log(
              'Yellow',
              '15:30',
              back % 2 === 0 ? ['Restless', 'School'] : ['Worried', 'Homework'],
            );
          }
          if (back % 4 === 1) {
            await log('Blue', '19:45', ['Tired', 'Bedtime']);
          }
        }
        await api.post(`/feelings/children/${emil.id}/check-ins`, {
          zone: 'Green',
          tags: ['Calm'],
          note: '',
          date: todayIso,
          time: '07:00:00',
        });
        await api.put(`/feelings/children/${emil.id}/prompt-times`, {
          times: ['07:00', '15:00', '19:30'],
        });

        await api.put(`/feelings/children/${ida.id}/display-mode`, { displayMode: 'FacesOnly' });
        await makeChildLoginUsable(DEMO_USERNAMES.sibling);
        const idaApi = await Api.as(DEMO_USERNAMES.sibling, DEMO_PASSWORD);
        await idaApi.post('/feelings/me/check-ins', { zone: 'Green', tags: ['Happy'] });

        return await api.post<{ token: string }>(`/feelings/children/${emil.id}/share-links`, {
          expiresAt: null,
        });
      } catch (error: unknown) {
        warn(error);
        return null;
      }
    })();

    // Doctor visit summary (docs/backend/analysis/doctor-visit-summary.md) ----------------------
    // Emil's next follow-up: the last four weeks, which take in the 10 mg weeks, the dose change,
    // the logged nights and the feelings above, with Sara's questions and a link for the clinic.
    const visitSummary = await (async () => {
      try {
        const summary = await api.post<{ id: string }>(`/visit-summaries/children/${emil.id}`, {
          title: 'Follow-up with Dr. Lund',
          visitDate: inDays(5),
          from: inDays(-27),
          to: inDays(0),
          sections: ['Medicine', 'Sleep', 'Feelings'],
          note:
            'The morning dose went up two weeks ago. School says mornings are calmer, but the afternoons after school are harder, especially on bus days.\n' +
            '- Is the afternoon crash the medicine wearing off?\n' +
            '- Appetite at lunch is poor since the change. Should we watch his weight?\n' +
            '- Falling asleep takes longer on school nights. Should we move the melatonin earlier?',
        });
        const link = await api.post<{ token: string }>(
          `/visit-summaries/children/${emil.id}/${summary.id}/share-links`,
          { expiresAt: null },
        );
        return { id: summary.id, token: link.token };
      } catch (error: unknown) {
        warn(error);
        return null;
      }
    })();

    // First – Then board (docs/backend/analysis/first-then-board.md) -----------------------------
    // Two earlier boards, so the guardian form has "Used before" cards, then today's
    // "Homework → iPad, 20 min", which Emil has ticked: his page shows the Then unlocked with the
    // countdown, and his home page and Sara's dashboard show the board.
    await (async () => {
      interface BoardDto {
        revision: number;
      }
      const board = `/first-then/children/${emil.id}`;
      let revision = 0;
      const set = async (
        first: { title: string; icon: string },
        then: { title: string; icon: string },
        thenMinutes: number | null,
      ) => {
        revision = (await api.put<BoardDto>(board, { revision, first, then, thenMinutes }))
          .revision;
      };
      try {
        await set(
          { title: 'Tidy your room', icon: 'pictogram:tidy-room' },
          { title: 'Lego', icon: 'pictogram:play' },
          null,
        );
        revision = (await api.post<BoardDto>(`${board}/end`, { revision })).revision;
        await set(
          { title: 'Shower', icon: 'pictogram:shower' },
          { title: 'Read together', icon: 'pictogram:read-story' },
          15,
        );
        revision = (await api.post<BoardDto>(`${board}/end`, { revision })).revision;
        await set(
          { title: 'Homework', icon: 'pictogram:homework' },
          { title: 'iPad', icon: 'pictogram:screen-time' },
          20,
        );

        const emilApi = await Api.as(DEMO_USERNAMES.child, DEMO_PASSWORD);
        await emilApi.post('/first-then/me/first/complete', { revision });
        await emilApi.dispose();
      } catch (error: unknown) {
        warn(error);
      }
    })();

    // House rules ---------------------------------------------------------------------------
    // A household book for the family group and one personal rule for Emil. Ida has read every
    // household rule (Sara went through them with her); Emil read "Dinner" before it changed and
    // hasn't read the others, so the guardian page and his page show "new" and "changed". Rules are
    // drafts until published (house-rules-publishing.md): Sara is still writing "Sleepovers", and has
    // an unpublished change to "Bedtime", so the guardian page shows both kinds of draft.
    interface RuleBookDto {
      rules: { id: string; title: string; revision: number }[];
    }
    const householdRules = `/house-rules/groups/${group.id}/rules`;
    await api.post(householdRules, {
      title: 'Screen time',
      body: [
        '| Day | Time | When |',
        '|:---|:---:|---|',
        '| Mon–Thu | 45 min | after homework |',
        '| Fri–Sun | 90 min | after lunch |',
        '',
        '- Tablet goes on the charger in the kitchen at **19:30**.',
        '- One reminder, then a 5-minute warning, then it’s off.',
      ].join('\n'),
    });
    await api.post(householdRules, {
      title: 'Dinner',
      body: 'Phones stay in the basket by the door.',
    });
    await api.post(householdRules, {
      title: 'Bedtime',
      body: '1. Pyjamas and teeth\n2. One story\n3. Lights out at **20:00**',
    });
    const household = await api.post<RuleBookDto>(`${householdRules}/publish`, {});
    const dinner = household.rules.find((rule) => rule.title === 'Dinner');
    for (const rule of household.rules) {
      await api
        .put(`${householdRules}/${rule.id}/acknowledgement`, {
          revision: rule.revision,
          childId: ida.id,
        })
        .catch(warn);
    }
    if (dinner) {
      await api
        .put(`${householdRules}/${dinner.id}/acknowledgement`, { revision: 1, childId: emil.id })
        .catch(warn);
      await api
        .put(`${householdRules}/${dinner.id}`, {
          title: 'Dinner',
          body: 'Phones stay in the basket by the door. **Ask** before you leave the table.',
          requireReacknowledgement: true,
        })
        .catch(warn);
      await api.post(`${householdRules}/${dinner.id}/publish`, {}).catch(warn);
      await api
        .put(`${householdRules}/${dinner.id}/acknowledgement`, { revision: 2, childId: ida.id })
        .catch(warn);
    }
    const bedtimeRule = household.rules.find((rule) => rule.title === 'Bedtime');
    if (bedtimeRule) {
      await api
        .put(`${householdRules}/${bedtimeRule.id}`, {
          title: 'Bedtime',
          body: '1. Pyjamas and teeth\n2. One story\n3. Lights out at **20:00**, **20:30** on Fridays',
          requireReacknowledgement: true,
        })
        .catch(warn);
    }
    await api.post(householdRules, {
      title: 'Sleepovers',
      body: '1. Ask at least two days before.\n2. Pack your own toothbrush and pyjamas.\n3. Call home before bedtime.',
    });
    const personalRules = `/house-rules/children/${emil.id}/rules`;
    await api.post(personalRules, {
      title: 'Gaming',
      body: '- [x] Homework first\n- [ ] 45 minutes on school days\n- [ ] Stop when the timer rings',
    });
    await api.post(`${personalRules}/publish`, {}).catch(warn);

    // Work locations ------------------------------------------------------------------------
    const office = await api.post<Named>('/work-locations/me/locations', {
      name: 'Office',
      icon: '🏢',
      color: '#6366f1',
    });
    const home = await api.post<Named>('/work-locations/me/locations', {
      name: 'Home office',
      icon: '🏠',
      color: '#10b981',
    });
    await api.put('/work-locations/me/pattern', {
      cycleWeeks: 1,
      anchorMonday: mondayIso,
      days: [
        { week: 0, day: 'Monday', locationId: office.id },
        { week: 0, day: 'Tuesday', locationId: home.id },
        { week: 0, day: 'Wednesday', locationId: office.id },
        { week: 0, day: 'Thursday', locationId: office.id },
        { week: 0, day: 'Friday', locationId: home.id },
      ],
    });

    // Babysitters ---------------------------------------------------------------------------
    const maja = await api.post<Named>('/babysitters/me', {
      name: 'Maja',
      contactInfo: '+45 20 30 40 50',
    });
    await api.post('/babysitters/me', { name: 'Freja', contactInfo: 'freja@example.com' });

    // Pickups -------------------------------------------------------------------------------
    for (const date of planDays.filter(isWeekday).map(isoDate)) {
      const weekday = weekdayOf(date);
      await api.put(`/pickups/children/${emil.id}/assignments?date=${date}&slot=DropOff`, {
        assignee: { kind: 0, guardianId: me.id },
        time: '07:45:00',
        notes: null,
      });
      await api.put(`/pickups/children/${emil.id}/assignments?date=${date}&slot=PickUp`, {
        assignee:
          weekday === 4
            ? { kind: 3, hostName: 'Oscar’s family', location: 'Birkevej 12', contactInfo: '' }
            : weekday === 3
              ? { kind: 4, guardianId: me.id, babysitterId: maja.id }
              : { kind: 0, guardianId: me.id },
        time: weekday === 2 || weekday === 4 ? '17:30:00' : '15:00:00',
        notes: weekday === 2 ? 'After football' : null,
      });
    }
    // Sara's own calendar subscription to the slots she does, so the card shows an issued link.
    await api.post('/pickups/me/ical-tokens', {});

    // Night duty: Emil alternates between Mom and Dad over two weeks, with a weekly screen night,
    // from today on (a schedule can't start in the past). Then two changed nights: the babysitter
    // tomorrow and a sleepover at Grandma's the night after.
    const mom = { kind: 0, guardianId: me.id };
    const dad = { kind: 0, guardianId: jonas.id };
    const night = (week: number, day: string, responsible: object | null, note = '') => ({
      week,
      day,
      entry: { responsible: responsible ?? { kind: 3 }, note },
    });
    // The seed's calendar is DEMO_NOW, so the API must run on the demo clock (Demo__Now, which
    // playwright.screenshots.config.ts sets on the API it starts). A dev API on the real clock
    // would show another week on the night duty page and reject a schedule dated in the demo past.
    const schedule = await api.get<{ today: string }>(`/night-duty/children/${emil.id}`);
    if (schedule.today !== todayIso) {
      throw new Error(
        `The API is not on the demo clock: it says today is ${schedule.today}, the demo day is ${todayIso}. ` +
          'Stop the dev API (fuser -k -TERM 5193/tcp 7076/tcp) and let `task docs:screenshots` start it with Demo__Now.',
      );
    }
    await api.put(`/night-duty/children/${emil.id}/pattern`, {
      cycleWeeks: 2,
      anchorMonday: mondayIso,
      days: [
        night(0, 'Monday', mom),
        night(0, 'Tuesday', dad),
        night(0, 'Wednesday', mom),
        night(0, 'Thursday', mom),
        night(0, 'Friday', dad, 'Screen night 📱'),
        night(0, 'Saturday', dad),
        night(0, 'Sunday', mom),
        night(1, 'Monday', dad),
        night(1, 'Tuesday', mom),
        night(1, 'Wednesday', dad),
        night(1, 'Thursday', dad),
        night(1, 'Friday', mom, 'Screen night 📱'),
        night(1, 'Saturday', mom),
      ],
    });
    await api.put(`/night-duty/children/${emil.id}/overrides`, {
      nights: [
        {
          date: isoDate(addDays(today, 1)),
          entry: { responsible: { kind: 1, guardianId: me.id, babysitterId: maja.id }, note: '' },
        },
        {
          date: isoDate(addDays(today, 2)),
          entry: {
            responsible: { kind: 2, hostName: 'Grandma Lis', location: 'Skovvej 12' },
            note: '',
          },
        },
      ],
    });
    // Sara's calendar subscription to Emil's nights, so the night duty page shows an issued link.
    await api.post(`/night-duty/children/${emil.id}/ical-tokens`, {});
    // The schedule only starts today, so the logged sleep-diary nights get their night duty from
    // one-off past nights: Mom and Dad alternating every two nights, Friday a screen night. The
    // sleep diary shows them next to each night.
    await api.put(`/night-duty/children/${emil.id}/overrides`, {
      nights: Array.from({ length: 10 }, (_, index) => {
        const back = index + 1;
        const date = addDays(today, -back);
        return {
          date: isoDate(date),
          entry: {
            responsible: Math.floor(back / 2) % 2 === 0 ? mom : dad,
            note: date.getUTCDay() === 5 ? 'Screen night 📱' : '',
          },
        };
      }),
    });

    // Print template ------------------------------------------------------------------------
    const row = (fields: Record<string, unknown>) => ({
      childId: null,
      mealGroupId: null,
      mealSlot: null,
      guardianId: null,
      workLocationId: null,
      calendarIds: null,
      assignedToId: null,
      titleFilter: null,
      maxItems: null,
      showTime: false,
      showAssignee: false,
      heightWeight: 1,
      ...fields,
    });
    const template = await api.post<Named>('/print-templates', {
      name: 'Fridge week plan',
      groupId: group.id,
    });
    await api.put(`/print-templates/${template.id}/rows`, {
      rows: [
        row({
          kind: 'CalendarEvents',
          label: 'Activities',
          calendarIds: [school.id],
          showTime: true,
          heightWeight: 2,
        }),
        row({ kind: 'Pickup', label: 'Pickup', childId: emil.id }),
        row({ kind: 'NightDuty', label: 'Night', childId: emil.id }),
        row({ kind: 'Meal', label: 'Dinner', childId: emil.id, mealSlot: 'Dinner' }),
        row({ kind: 'WorkLocation', label: 'Mom works', guardianId: me.id }),
        row({
          kind: 'TaskChecklist',
          label: 'Emil’s tasks',
          calendarIds: [family.id],
          assignedToId: emil.id,
          heightWeight: 2,
        }),
        row({
          kind: 'CalendarAgenda',
          label: 'Family week',
          calendarIds: [family.id, school.id],
          heightWeight: 2,
        }),
      ],
    });
    await api.put(`/print-templates/${template.id}/colors`, {
      colors: [{ guardianId: jonas.id, color: '#f97316' }],
    });
    await api.put(`/print-templates/${template.id}/babysitter-colors`, {
      colors: [{ guardianId: me.id, babysitterId: maja.id, color: '#a855f7' }],
    });

    // Invites, so the public invite pages have something to preview -------------------------
    await api
      .post(`/groups/${group.id}/invites`, { email: 'demo.invitee@buddy.test', role: 'Member' })
      .catch(warn);
    await api
      .post(`/users/me/children/${emil.id}/guardian-invites`, {
        email: 'demo.coparent@buddy.test',
        kind: 'Parent',
      })
      .catch(warn);

    return {
      guardian: { username: DEMO_USERNAMES.guardian, password: DEMO_PASSWORD },
      child: { username: DEMO_USERNAMES.child, password: DEMO_PASSWORD },
      printTemplateId: template.id,
      groupInviteToken: await inviteTokenFromMail('demo.invitee@buddy.test', 'invite'),
      guardianInviteToken: await inviteTokenFromMail('demo.coparent@buddy.test', 'guardian-invite'),
      sleepDiaryShareToken: sleepShare?.token ?? null,
      feelingsShareToken: feelingsShare?.token ?? null,
      visitSummaryId: visitSummary?.id ?? null,
      visitSummaryShareToken: visitSummary?.token ?? null,
      childId: emil.id,
      groupId: group.id,
      morningRoutineItemId: morningItem.id,
      sharedRange: { from: inDays(-13), to: todayIso },
    };
  } finally {
    await api.dispose();
  }
}

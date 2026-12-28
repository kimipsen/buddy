import { describe, expect, it } from 'vitest';

import { FeatureName } from '../../../core/features.service';
import { GUARDIAN_ROUTES } from '../guardian.routes';
import { NAV_GROUPS, visibleNavGroups } from './nav-items';

// Reached from the profile menu (settings, help) or from inside another page.
const NOT_IN_NAV = ['onboarding', 'admin', 'help'];

describe('NAV_GROUPS', () => {
  const links = NAV_GROUPS.flatMap((group) => group.items.map((item) => item.link));

  it('links to every top-level guardian page, and to nothing else', () => {
    const pages = GUARDIAN_ROUTES.flatMap((route) => route.children ?? [])
      .map((route) => route.path!)
      .filter((path) => !path.includes('/') && !NOT_IN_NAV.includes(path))
      .map((path) => (path === '' ? '/guardian' : `/guardian/${path}`));

    expect([...links].sort()).toEqual([...pages].sort());
  });

  it('lists each page once', () => {
    expect(new Set(links).size).toBe(links.length);
  });

  it('lists each page with its label, feature flag and exact-match flag', () => {
    const items = NAV_GROUPS.flatMap((group) => group.items).map((item) => ({
      link: item.link,
      label: item.label,
      feature: item.feature,
      exact: item.exact,
    }));

    expect(items).toEqual([
      { link: '/guardian', label: 'shell.nav.items.today', feature: undefined, exact: true },
      {
        link: '/guardian/calendar',
        label: 'shell.nav.items.calendar',
        feature: undefined,
        exact: undefined,
      },
      {
        link: '/guardian/mealplan',
        label: 'shell.nav.items.mealPlanner',
        feature: 'mealplans',
        exact: undefined,
      },
      {
        link: '/guardian/pickup',
        label: 'shell.nav.items.pickup',
        feature: 'pickups',
        exact: undefined,
      },
      {
        link: '/guardian/medicine',
        label: 'shell.nav.items.medicine',
        feature: 'medicines',
        exact: undefined,
      },
      {
        link: '/guardian/sleep-diary',
        label: 'shell.nav.items.sleepDiary',
        feature: 'sleepDiary',
        exact: undefined,
      },
      {
        link: '/guardian/feelings',
        label: 'shell.nav.items.feelings',
        feature: 'feelings',
        exact: undefined,
      },
      {
        link: '/guardian/visit-summaries',
        label: 'shell.nav.items.visitSummaries',
        feature: 'visitSummaries',
        exact: undefined,
      },
      {
        link: '/guardian/task-library',
        label: 'shell.nav.items.taskLibrary',
        feature: 'taskLibrary',
        exact: undefined,
      },
      {
        link: '/guardian/house-rules',
        label: 'shell.nav.items.houseRules',
        feature: 'houseRules',
        exact: undefined,
      },
      {
        link: '/guardian/transition-warnings',
        label: 'shell.nav.items.transitionWarnings',
        feature: 'transitionWarnings',
        exact: undefined,
      },
      {
        link: '/guardian/first-then',
        label: 'shell.nav.items.firstThen',
        feature: 'firstThen',
        exact: undefined,
      },
      {
        link: '/guardian/progress',
        label: 'shell.nav.items.progress',
        feature: 'progress',
        exact: undefined,
      },
      {
        link: '/guardian/flash-cards',
        label: 'shell.nav.items.flashCards',
        feature: 'flashCards',
        exact: undefined,
      },
      {
        link: '/guardian/babysitters',
        label: 'shell.nav.items.babysitters',
        feature: 'babysitters',
        exact: undefined,
      },
      {
        link: '/guardian/night-duty',
        label: 'shell.nav.items.nightDuty',
        feature: 'nightDuty',
        exact: undefined,
      },
      {
        link: '/guardian/work-locations',
        label: 'shell.nav.items.workLocations',
        feature: 'workLocations',
        exact: undefined,
      },
      {
        link: '/guardian/print',
        label: 'shell.nav.items.print',
        feature: 'printing',
        exact: undefined,
      },
    ]);
  });

  it('gives Today, Calendar, Meals and Sleep a phone tab, in that order', () => {
    const tabs = NAV_GROUPS.flatMap((group) => group.items)
      .filter((item) => item.tab)
      .map((item) => ({ link: item.link, label: item.tab!.label, icon: item.tab!.icon }));

    expect(tabs).toEqual([
      { link: '/guardian', label: 'shell.tabs.today', icon: 'today' },
      { link: '/guardian/calendar', label: 'shell.tabs.calendar', icon: 'calendar' },
      { link: '/guardian/mealplan', label: 'shell.tabs.meals', icon: 'meals' },
      { link: '/guardian/sleep-diary', label: 'shell.tabs.sleep', icon: 'sleep' },
    ]);
  });

  it('groups the pages as Every day, Health, Routines, then Family & helpers', () => {
    expect(NAV_GROUPS.map((group) => group.label)).toEqual([
      'shell.nav.groups.everyDay',
      'shell.nav.groups.health',
      'shell.nav.groups.routines',
      'shell.nav.groups.family',
    ]);
  });
});

describe('visibleNavGroups', () => {
  function offering(...disabled: FeatureName[]) {
    return {
      offers: (item: { readonly feature?: FeatureName }) =>
        item.feature === undefined || !disabled.includes(item.feature),
    };
  }

  it('keeps every group and page while every feature is on', () => {
    expect(visibleNavGroups(offering())).toEqual(NAV_GROUPS);
  });

  it('drops the pages of turned-off features and keeps the rest of their group', () => {
    const health = visibleNavGroups(offering('medicines')).find(
      (group) => group.label === 'shell.nav.groups.health',
    );

    expect(health?.items.map((item) => item.link)).toEqual([
      '/guardian/sleep-diary',
      '/guardian/feelings',
      '/guardian/visit-summaries',
    ]);
  });

  it('drops a group whose pages are all turned off', () => {
    const groups = visibleNavGroups(
      offering('medicines', 'sleepDiary', 'feelings', 'visitSummaries'),
    );

    expect(groups.map((group) => group.label)).toEqual([
      'shell.nav.groups.everyDay',
      'shell.nav.groups.routines',
      'shell.nav.groups.family',
    ]);
  });
});

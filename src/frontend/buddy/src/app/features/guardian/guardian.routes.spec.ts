import { Route } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { onboardingEntryGuard } from '../../core/onboarding.guard';
import { GuardianDashboard } from './dashboard';
import { HouseRulesPrintPage } from './house-rules/print/house-rules-print-page';
import { GUARDIAN_ROUTES } from './guardian.routes';
import { GuardianShell } from './shell/guardian-shell';
import { VisitSummaryPrintPage } from './visit-summaries/print/visit-summary-print-page';

function route(list: Route[], path: string): Route {
  const match = list.find((r) => r.path === path);
  if (!match) throw new Error(`No route with path ${path}`);
  return match;
}

describe('GUARDIAN_ROUTES', () => {
  it.each([
    ['house-rules/print/children/:childId', 'child'],
    ['house-rules/print/groups/:groupId', 'group'],
  ])('%s prints the %s scope', (path, scope) => {
    const match = route(GUARDIAN_ROUTES, path);

    expect(match.data).toEqual({ printScope: scope });
    expect(match.component).toBe(HouseRulesPrintPage);
  });

  it('prints a visit summary outside the shell', () => {
    const match = route(GUARDIAN_ROUTES, 'visit-summaries/print/:childId/:summaryId');

    expect(match.component).toBe(VisitSummaryPrintPage);
  });

  it('wraps the pages in the guardian shell at the empty path', () => {
    const shell = GUARDIAN_ROUTES.find((r) => r.component === GuardianShell);

    expect(shell).toBeDefined();
    expect(shell?.children?.length).toBeGreaterThan(0);
    expect(shell).toHaveProperty('path', '');
  });

  it('guards the dashboard with the onboarding entry guard', () => {
    const shell = GUARDIAN_ROUTES.find((r) => r.component === GuardianShell);
    const dashboard = shell?.children?.find((r) => r.component === GuardianDashboard);

    expect(dashboard).toBeDefined();
    expect(dashboard).toHaveProperty('path', '');
    expect(dashboard?.canActivate).toEqual([onboardingEntryGuard]);
  });
});

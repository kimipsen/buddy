import { CalendarRole, CalendarSummary } from '../../../../core/calendars.service';

export const CALENDAR_ROLES: readonly CalendarRole[] = ['Owner', 'Contributor', 'Viewer'];

// One calendar per role, shared by the panel spec and the Manage calendars spec.
export function calendarSummary(
  role: CalendarRole,
  overrides: Partial<CalendarSummary> = {},
): CalendarSummary {
  return { id: 'cal-1', name: 'Family', role, ...overrides } as CalendarSummary;
}

export const ownerCalendar = (overrides: Partial<CalendarSummary> = {}) =>
  calendarSummary('Owner', overrides);
export const contributorCalendar = (overrides: Partial<CalendarSummary> = {}) =>
  calendarSummary('Contributor', overrides);
export const viewerCalendar = (overrides: Partial<CalendarSummary> = {}) =>
  calendarSummary('Viewer', overrides);

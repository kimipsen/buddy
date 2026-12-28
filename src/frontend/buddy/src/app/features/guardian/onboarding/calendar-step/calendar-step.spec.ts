import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { CalendarsService } from '../../../../core/calendars.service';
import { GroupsService } from '../../../../core/groups.service';
import { OnboardingSetup } from '../../../../core/onboarding.service';
import {
  buttonByText,
  calendarDetail,
  groupDetail,
  settle,
  setupWith,
  submit,
  typeInto,
} from '../../../../../testing/onboarding-fixture';
import { CalendarStep } from './calendar-step';

describe('CalendarStep', () => {
  async function setup(setupState: OnboardingSetup = setupWith()) {
    const calendars: Partial<CalendarsService> = {
      createCalendar: vi.fn(async () => ({
        id: 'cal-new',
        name: 'Family',
        icon: '📅',
        role: 'Owner' as const,
      })),
    };
    const groups: Partial<GroupsService> = {
      updateCalendarPermissionPolicy: vi.fn(async () => {}),
    };

    await TestBed.configureTestingModule({
      imports: [CalendarStep],
      providers: [
        { provide: CalendarsService, useValue: calendars },
        { provide: GroupsService, useValue: groups },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(CalendarStep);
    fixture.componentRef.setInput('setup', setupState);
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    await settle(fixture);

    return { fixture, compiled: fixture.nativeElement as HTMLElement, calendars, groups, changed };
  }

  it('creates a calendar owned by the setup group', async () => {
    const { fixture, compiled, calendars, changed } = await setup();

    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingCalendarName')!, 'Family');
    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingCalendarIcon')!, '🏠');
    const zone = compiled.querySelector<HTMLSelectElement>('#onboardingCalendarTimeZone')!;
    typeInto(zone, zone.options[0]!.value);
    await settle(fixture);
    submit(compiled);
    await settle(fixture);

    expect(calendars.createCalendar).toHaveBeenCalledWith({
      name: 'Family',
      timeZoneId: zone.options[0]!.value,
      groupId: 'group-1',
      icon: '🏠',
    });
    expect(changed).toHaveBeenCalled();
    expect(compiled.querySelector<HTMLInputElement>('#onboardingCalendarName')!.value).toBe('');
    expect(compiled.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
  });

  it('shows the group’s actual policy and no fix when children can only view', async () => {
    const { compiled } = await setup();

    expect(compiled.textContent).toContain('Admins: can add and change items');
    expect(compiled.textContent).toContain('Children and other members: can see it');
    expect(buttonByText(compiled, 'Make children view-only')).toBeUndefined();
  });

  it('offers an explicit change when members could edit the calendar', async () => {
    const { fixture, compiled, groups, changed } = await setup(
      setupWith({
        group: groupDetail({
          calendarPermissionPolicy: { Owner: 'Owner', Admin: 'Contributor', Member: 'Contributor' },
        }),
      }),
    );

    expect(compiled.textContent).toContain('Members, including your children, can change');
    buttonByText(compiled, 'Make children view-only')!.click();
    await settle(fixture);

    expect(groups.updateCalendarPermissionPolicy).toHaveBeenCalledWith('group-1', {
      Owner: 'Owner',
      Admin: 'Contributor',
      Member: 'Viewer',
    });
    expect(changed).toHaveBeenCalled();
  });

  it('lists the group’s calendars', async () => {
    const { compiled } = await setup(
      setupWith({ calendars: [calendarDetail({ name: 'School' })] }),
    );

    expect(compiled.textContent).toContain('Calendars in your group');
    expect(compiled.textContent).toContain('School');
  });

  it('labels the Owner role in the shared policy', async () => {
    const { compiled } = await setup(
      setupWith({
        group: groupDetail({
          calendarPermissionPolicy: { Owner: 'Owner', Admin: 'Owner', Member: 'Viewer' },
        }),
      }),
    );

    expect(compiled.textContent).toContain('Admins: can manage it');
  });

  it('starts with an empty name and a disabled submit', async () => {
    const { compiled } = await setup();

    expect(compiled.querySelector<HTMLInputElement>('#onboardingCalendarName')!.value).toBe('');
    expect(compiled.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
  });

  it('creates with the default icon and a trimmed name', async () => {
    const { fixture, compiled, calendars } = await setup();

    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingCalendarName')!, '  Family  ');
    await settle(fixture);
    submit(compiled);
    await settle(fixture);

    expect(calendars.createCalendar).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Family', icon: '📅', groupId: 'group-1' }),
    );
  });

  it('trims the icon', async () => {
    const { fixture, compiled, calendars } = await setup();

    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingCalendarName')!, 'Family');
    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingCalendarIcon')!, ' 🏠 ');
    await settle(fixture);
    submit(compiled);
    await settle(fixture);

    expect(calendars.createCalendar).toHaveBeenCalledWith(expect.objectContaining({ icon: '🏠' }));
  });

  it('sends no icon when it is cleared to blanks', async () => {
    const { fixture, compiled, calendars } = await setup();

    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingCalendarName')!, 'Family');
    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingCalendarIcon')!, '   ');
    await settle(fixture);
    submit(compiled);
    await settle(fixture);

    expect(calendars.createCalendar).toHaveBeenCalledWith(expect.objectContaining({ icon: null }));
  });

  it('shows an error when the calendar can’t be created', async () => {
    const { fixture, compiled, calendars, changed } = await setup();
    calendars.createCalendar = vi.fn().mockRejectedValue(new Error('boom'));

    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingCalendarName')!, 'Family');
    await settle(fixture);
    submit(compiled);
    await settle(fixture);

    expect(compiled.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Unable to create the calendar.',
    );
    expect(changed).not.toHaveBeenCalled();
    expect(compiled.querySelector<HTMLInputElement>('#onboardingCalendarName')!.value).toBe(
      'Family',
    );
  });

  it('shows an error when the policy can’t be changed', async () => {
    const { fixture, compiled, groups, changed } = await setup(
      setupWith({
        group: groupDetail({
          calendarPermissionPolicy: { Owner: 'Owner', Admin: 'Contributor', Member: 'Contributor' },
        }),
      }),
    );
    groups.updateCalendarPermissionPolicy = vi.fn().mockRejectedValue(new Error('boom'));

    buttonByText(compiled, 'Make children view-only')!.click();
    await settle(fixture);

    expect(compiled.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Unable to change who can edit the calendar.',
    );
    expect(changed).not.toHaveBeenCalled();
  });
});

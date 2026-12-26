import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth.service';
import { CalendarsService } from '../../../core/calendars.service';
import { GroupsService } from '../../../core/groups.service';
import { GuardiansService } from '../../../core/guardians.service';
import { CurrentUser, UsersService } from '../../../core/users.service';
import { GuardianAdmin } from './admin';
import { disableFeatures } from '../../../../testing/features-fixture';

// GuardianAdmin is a pure composition shell -- it wires together six already-covered admin
// sections (see each section's own .spec.ts for its behavior) plus a static back link, with no
// logic of its own. This spec only checks that the whole tree constructs and renders without
// throwing, and that every section is present, mirroring the other shell specs in this phase.
describe('GuardianAdmin', () => {
  const currentUser: CurrentUser = {
    showVisualTimers: true,
    homeworkChunks: { focusMinutes: 15, breakMinutes: 5 },
    timerPreferences: {
      shape: 'Disc',
      size: 'Large',
      color: 'Routine',
      showMinutes: true,
      chime: true,
      chimeSound: 'Bell',
      chimeOnHome: false,
    },
    allowChime: true,
    id: 'guardian-1',
    email: { value: 'guardian@buddy.test', isVerified: true },
    userName: 'guardian',
    name: { givenName: 'Gina', familyName: 'G' },
    callingName: '',
    timeZoneId: 'UTC',
    language: 'en',
  };

  // The stubbed services are called directly rather than through HttpClient, so no PendingTasks
  // entry is registered and whenStable() would resolve immediately without waiting for them. A
  // macrotask flush drains any depth of chained awaits instead -- see docs/testing.md ("Waiting
  // for async work in component tests").
  async function settle(fixture: { detectChanges: () => void }) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  }

  function provideStubs() {
    const usersStub: Partial<UsersService> = {
      ensureCurrentUser: vi.fn(async () => currentUser),
      updateName: vi.fn(),
      updateTimeZone: vi.fn(),
      updateLanguage: vi.fn(),
      deleteCurrentUser: vi.fn(async () => undefined),
    };
    const authStub: Partial<AuthService> = { logout: vi.fn() };
    const guardiansStub: Partial<GuardiansService> = {
      listMyChildren: vi.fn(async () => []),
      listGuardianInvites: vi.fn(async () => []),
    };
    const calendarsStub: Partial<CalendarsService> = {
      listMyCalendars: vi.fn(async () => []),
      listIcalTokens: vi.fn(async () => []),
    };
    const groupsStub: Partial<GroupsService> = { listMyGroups: vi.fn(async () => []) };

    return [
      { provide: UsersService, useValue: usersStub },
      { provide: AuthService, useValue: authStub },
      { provide: GuardiansService, useValue: guardiansStub },
      { provide: CalendarsService, useValue: calendarsStub },
      { provide: GroupsService, useValue: groupsStub },
    ];
  }

  async function setup() {
    await TestBed.configureTestingModule({
      imports: [GuardianAdmin],
      providers: [provideRouter([]), ...provideStubs()],
    }).compileComponents();

    const fixture = TestBed.createComponent(GuardianAdmin);

    return { fixture };
  }

  it('renders every admin section and the back-to-dashboard link without throwing', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Manage your household.');
    expect(compiled.querySelector('a[href="/guardian"]')).toBeTruthy();

    const selectors = [
      'app-my-profile',
      'app-manage-children',
      'app-manage-calendars',
      'app-manage-groups',
      'app-download-my-data',
      'app-delete-account',
    ];
    for (const selector of selectors) {
      expect(compiled.querySelector(selector)).toBeTruthy();
    }
  });

  it('leaves out the AI provider settings while the AI assistant is turned off', async () => {
    disableFeatures('mealplanAiAssistant');
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-ai-provider-settings')).toBeNull();
    expect(compiled.querySelector('app-download-my-data')).toBeTruthy();
  });

  describe('fragment target', () => {
    // jsdom has no layout, so scrollIntoView doesn't exist; record calls on the prototype instead.
    const scrolled: string[] = [];
    const scrollOptions: unknown[] = [];

    beforeEach(() => {
      scrolled.length = 0;
      scrollOptions.length = 0;
      Element.prototype.scrollIntoView = vi.fn(function (this: Element, options?: unknown) {
        scrolled.push(this.id);
        scrollOptions.push(options);
      });
    });

    afterEach(() => {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    });

    async function open(url: string) {
      TestBed.configureTestingModule({
        providers: [
          provideRouter([{ path: 'admin', component: GuardianAdmin }]),
          ...provideStubs(),
        ],
      });
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(url);
      // Let afterNextRender and the stubbed loads run.
      harness.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 0));
      harness.detectChanges();
      await TestBed.inject(ApplicationRef).whenStable();
      return harness.routeNativeElement as HTMLElement;
    }

    it('marks the Manage calendars heading as a focusable, offset scroll target', async () => {
      const page = await open('/admin');

      const heading = page.querySelector<HTMLElement>('#manage-calendars');
      expect(heading?.tagName).toBe('H3');
      expect(heading?.getAttribute('tabindex')).toBe('-1');
      expect(heading?.classList.contains('scroll-mt-28')).toBe(true);
      expect(scrolled).toEqual([]);
    });

    it('scrolls to and focuses the heading for #manage-calendars', async () => {
      const page = await open('/admin#manage-calendars');

      const heading = page.querySelector<HTMLElement>('#manage-calendars');
      expect(scrolled[0]).toBe('manage-calendars');
      expect(scrollOptions[0]).toEqual({ block: 'start' });
      expect(document.activeElement).toBe(heading);
    });

    it('scrolls a second time once the app is stable', async () => {
      await open('/admin#manage-calendars');

      expect(scrolled).toEqual(['manage-calendars', 'manage-calendars']);
    });

    it('skips the second scroll when the user has scrolled away', async () => {
      const scrollY = vi.spyOn(window, 'scrollY', 'get').mockReturnValue(0);
      Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
        scrolled.push(this.id);
        // The first scroll lands at 100; the user then moves on before the app is stable.
        scrollY.mockReturnValueOnce(100).mockReturnValue(400);
      });

      await open('/admin#manage-calendars');
      scrollY.mockRestore();

      expect(scrolled).toEqual(['manage-calendars']);
    });

    it('ignores an unknown fragment', async () => {
      const page = await open('/admin#nope');

      expect(page.querySelector('#manage-calendars')).toBeTruthy();
      expect(scrolled).toEqual([]);
    });

    it('does not scroll without a fragment', async () => {
      await open('/admin');

      expect(scrolled).toEqual([]);
    });
  });
});

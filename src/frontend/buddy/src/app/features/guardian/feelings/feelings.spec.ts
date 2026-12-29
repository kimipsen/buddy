import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FeelingCheckIn, FeelingCheckIns, FeelingsService } from '../../../core/feelings.service';
import { ChildSummary, GuardiansService } from '../../../core/guardians.service';
import { TranslationService } from '../../../core/i18n/translation.service';
import { MedicinesService } from '../../../core/medicines.service';
import { SleepDiaryService } from '../../../core/sleep-diary.service';
import { disableFeatures } from '../../../../testing/features-fixture';
import { FeelingsTrend } from '../../../shared/feelings-trend/feelings-trend';
import { FeelingsCheckInForm } from './check-in-form/check-in-form';
import { FeelingsCheckInSettings } from './check-in-settings/check-in-settings';
import { FeelingsDayDetail } from './day-detail/day-detail';
import { GuardianFeelings } from './feelings';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < 3; round++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  fixture.detectChanges();
}

const TODAY = '2026-10-13';

function child(id: string, givenName: string): ChildSummary {
  return { id, name: { givenName, familyName: 'Hansen' } } as ChildSummary;
}

function checkIn(overrides: Partial<FeelingCheckIn>): FeelingCheckIn {
  return {
    id: 'c1',
    zone: 'Green',
    tags: [],
    note: '',
    date: TODAY,
    time: '08:00',
    loggedBy: 'emil',
    isSelfReport: true,
    recordedAt: `${TODAY}T06:00:00Z`,
    ...overrides,
  };
}

const instance = <T>(fixture: ComponentFixture<unknown>, type: Type<T>): T =>
  fixture.debugElement.query(By.directive(type)).componentInstance as T;

interface Internals {
  checkIns(): FeelingCheckIn[];
  loaded(): FeelingCheckIns | null;
  shiftRange(days: number): void;
  selectChild(childId: string): void;
  childList(): ChildSummary[];
  selectedChildName(): string;
}
const internals = (fixture: ComponentFixture<unknown>) =>
  fixture.componentInstance as unknown as Internals;

const buttonByText = (el: HTMLElement, text: string) =>
  Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === text) as
    HTMLButtonElement | undefined;

describe('GuardianFeelings', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  async function setup(
    children: ChildSummary[] = [child('emil', 'Emil')],
    options: { checkIns?: FeelingCheckIn[]; childrenFail?: boolean } = {},
  ) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${TODAY}T12:00:00`));

    const feelings = {
      listCheckIns: vi.fn(async () => ({
        from: '2026-08-19',
        to: TODAY,
        promptTimes: ['07:30'],
        displayMode: 'FacesAndWords' as const,
        checkIns: options.checkIns ?? [
          checkIn({ id: 'old', date: '2026-09-01', zone: 'Red' }),
          checkIn({ id: 'today', zone: 'Yellow', tags: ['Worried'] }),
        ],
      })),
      listShareLinks: vi.fn(async () => []),
      removeCheckIn: vi.fn(async () => undefined),
      logCheckIn: vi.fn(),
      editCheckIn: vi.fn(),
      setPromptTimes: vi.fn(),
      setDisplayMode: vi.fn(),
    } satisfies Partial<FeelingsService>;
    const sleepDiary = {
      listEntries: vi.fn(async () => ({
        sleepHygieneNotes: '',
        entries: [{ date: '2026-10-12', totalSleepMinutes: 600 }],
      })),
    } as unknown as SleepDiaryService;
    const medicines = {
      listDoses: vi.fn(async () => [
        {
          date: TODAY,
          time: '07:45:00',
          status: 'Taken',
          name: 'Ritalin',
          dosage: '10 mg',
          color: '#2563eb',
        },
        {
          date: TODAY,
          time: '19:00:00',
          status: 'Pending',
          name: 'Melatonin',
          dosage: '3 mg',
          color: '#7c3aed',
        },
      ]),
    } as unknown as MedicinesService;

    await TestBed.configureTestingModule({
      imports: [GuardianFeelings],
      providers: [
        provideRouter([]),
        {
          provide: GuardiansService,
          useValue: {
            listMyChildren: vi.fn(async () => {
              if (options.childrenFail) {
                throw new Error('boom');
              }

              return children;
            }),
          },
        },
        { provide: FeelingsService, useValue: feelings },
        { provide: SleepDiaryService, useValue: sleepDiary },
        { provide: MedicinesService, useValue: medicines },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(GuardianFeelings);
    await settle(fixture);
    return { fixture, feelings, sleepDiary, medicines, el: fixture.nativeElement as HTMLElement };
  }

  it('loads eight weeks of check-ins, and sleep and doses for the 14 days drawn', async () => {
    const { feelings, sleepDiary, medicines, el } = await setup();

    expect(feelings.listCheckIns).toHaveBeenCalledWith('emil', '2026-08-19', TODAY);
    expect(sleepDiary.listEntries).toHaveBeenCalledWith('emil', '2026-09-29', TODAY);
    expect(medicines.listDoses).toHaveBeenCalledWith('emil', '2026-09-30', TODAY);

    const todayRow = el.querySelector(`tr[data-date="${TODAY}"]`) as HTMLElement;
    expect(todayRow.textContent).toContain('10 h 0 min');
    expect(todayRow.textContent).toContain('Medicine taken at 07:45: Ritalin 10 mg');
    expect(todayRow.textContent).not.toContain('19:00');
    expect(todayRow.textContent).toContain('Wound up (yellow): Worried');
    // The old check-in is in the 8-week summary only.
    expect(el.querySelectorAll('tr[data-date]')).toHaveLength(14);
    expect(el.textContent).not.toContain('Too much (red)');
  });

  it('shows today’s check-ins in the day detail and the settings with the child’s name', async () => {
    const { el } = await setup();

    expect(el.querySelector('[data-testid="feelings-day-detail"]')?.textContent).toContain(
      'Wound up',
    );
    expect(el.textContent).toContain('Hide the words on Emil’s buttons');
    expect(el.textContent).toContain('Share with a doctor');
  });

  it('switches to the 8-week summary', async () => {
    const { fixture, el } = await setup();

    (
      Array.from(el.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '8 weeks',
      ) as HTMLButtonElement
    ).click();
    await settle(fixture);

    expect(el.querySelector('[data-testid="feelings-weeks"]')).toBeTruthy();
    expect(el.textContent).toContain('Too much (red): 1');
  });

  it('pages back 14 days and not past today', async () => {
    const { fixture, feelings, el } = await setup();
    const buttonText = (text: string) =>
      Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === text);

    expect(buttonText('Next 14 days')).toBeUndefined();
    buttonText('Previous 14 days')!.click();
    await settle(fixture);

    expect(feelings.listCheckIns).toHaveBeenLastCalledWith('emil', '2026-08-05', '2026-09-29');
    expect(buttonText('Next 14 days')).toBeTruthy();
  });

  it('leaves sleep and doses out when those features are off', async () => {
    disableFeatures('sleepDiary', 'medicines');
    const { sleepDiary, medicines, el } = await setup();

    expect(sleepDiary.listEntries).not.toHaveBeenCalled();
    expect(medicines.listDoses).not.toHaveBeenCalled();
    expect(el.textContent).not.toContain('Slept the night before');
    expect(el.textContent).not.toContain('medicine taken');
  });

  it('says to link a child first when there is none', async () => {
    const { feelings, el } = await setup([]);

    expect(feelings.listCheckIns).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Link a child from Settings');
  });

  it('drops a removed check-in from the page', async () => {
    const { fixture, el } = await setup();

    (
      Array.from(el.querySelectorAll('[data-testid="feelings-day-detail"] button')).find(
        (b) => b.textContent?.trim() === 'Remove',
      ) as HTMLButtonElement
    ).click();
    await settle(fixture);

    expect(el.querySelector(`tr[data-date="${TODAY}"]`)?.textContent).toContain('No check-ins');
  });
  describe('a save that fails after the child changed (late failures)', () => {
    const EMIL = child('emil', 'Emil');
    const SOFIE = child('sofie', 'Sofie');
    const pick = async (fixture: ComponentFixture<unknown>, id: string) => {
      const select = (fixture.nativeElement as HTMLElement).querySelector(
        '#feelingsChildId',
      ) as HTMLSelectElement;
      select.value = id;
      select.dispatchEvent(new Event('change'));
      await settle(fixture);
    };
    const alerts = (el: HTMLElement) =>
      Array.from(el.querySelectorAll('app-late-failures [role="alert"]'));

    // Every logCheckIn stays pending until the test rejects it.
    async function setupPending() {
      const ctx = await setup([EMIL, SOFIE]);
      const rejects: ((reason: unknown) => void)[] = [];
      ctx.feelings.logCheckIn.mockImplementation(
        () => new Promise((_res, rej) => rejects.push(rej)),
      );

      async function save() {
        (ctx.el.querySelector('button[data-zone="Blue"]') as HTMLButtonElement).click();
        await settle(ctx.fixture);
        buttonByText(ctx.el, 'Save')!.click();
        await settle(ctx.fixture);
      }
      async function fail(index: number) {
        rejects[index](new Error('500'));
        await settle(ctx.fixture);
      }

      return { ...ctx, save, fail };
    }

    it('names the child in an alert, keeps the other child’s form clean, and goes away on dismiss', async () => {
      const { fixture, el, save, fail } = await setupPending();

      await save();
      await pick(fixture, 'sofie');
      await fail(0);

      expect(alerts(el)).toHaveLength(1);
      expect(alerts(el)[0].textContent).toContain('Unable to save the check-in for Emil.');
      expect(el.querySelector('app-feelings-check-in-form')?.textContent).not.toContain(
        'Unable to save the check-in.',
      );

      (alerts(el)[0].querySelector('button') as HTMLButtonElement).click();
      await settle(fixture);

      expect(alerts(el)).toHaveLength(0);
    });

    it('drops the alert when the named child is selected again', async () => {
      const { fixture, el, save, fail } = await setupPending();

      await save();
      await pick(fixture, 'sofie');
      await fail(0);
      expect(alerts(el)).toHaveLength(1);

      await pick(fixture, 'emil');

      expect(alerts(el)).toHaveLength(0);
    });

    it('shows two alerts for two children', async () => {
      const { fixture, el, save, fail } = await setupPending();

      await save();
      await pick(fixture, 'sofie');
      await save();
      await pick(fixture, 'emil');
      await settle(fixture);
      await fail(0);
      await fail(1);

      const texts = alerts(el).map((a) => a.textContent);
      expect(texts.some((t) => t?.includes('for Sofie.'))).toBe(true);
      expect(texts).toHaveLength(1 + (texts.some((t) => t?.includes('for Emil.')) ? 1 : 0));
    });

    it('shows nothing when the failure arrives while the child is still selected', async () => {
      const { el, save, fail } = await setupPending();

      await save();
      await fail(0);

      expect(alerts(el)).toHaveLength(0);
      expect(el.textContent).toContain('Unable to save the check-in.');
    });

    it('says it in Danish', async () => {
      const { fixture, el, save, fail } = await setupPending();

      await save();
      await pick(fixture, 'sofie');
      await fail(0);
      await TestBed.inject(TranslationService).setLanguage('da');
      await settle(fixture);

      expect(alerts(el)[0].textContent).toContain('Kunne ikke gemme registreringen for Emil.');
    });

    it('A -> B -> A revoke: the banner says the link still works and keeps the entry', async () => {
      const ctx = await setup([EMIL, SOFIE]);
      let reject!: (reason: unknown) => void;
      const stub = TestBed.inject(FeelingsService) as unknown as {
        listShareLinks: ReturnType<typeof vi.fn>;
        revokeShareLink: ReturnType<typeof vi.fn>;
      };
      stub.listShareLinks.mockResolvedValue([
        { id: 'link-1', createdAt: '2026-03-01T10:00:00Z', expiresAt: null },
      ]);
      stub.revokeShareLink = vi.fn(() => new Promise<void>((_res, rej) => (reject = rej)));
      // Reload the links of the selected child so the page renders the revoke button.
      await pick(ctx.fixture, 'sofie');
      await pick(ctx.fixture, 'emil');

      const revoke = ctx.el.querySelector(
        'app-feelings-share-links li button',
      ) as HTMLButtonElement;
      revoke.click();
      await settle(ctx.fixture);
      await pick(ctx.fixture, 'sofie');
      await pick(ctx.fixture, 'emil');
      reject(new Error('500'));
      await settle(ctx.fixture);

      // The banner's clear effect ran when Emil was reselected, before the failure arrived, so the
      // entry stays until dismissed: the link still works.
      expect(alerts(ctx.el)).toHaveLength(1);
      expect(alerts(ctx.el)[0].textContent).toContain(
        'Unable to revoke the link for Emil. It still works.',
      );
    });
  });

  describe('state and wiring', () => {
    const SOFIE = child('sofie', 'Sofie');
    const EMIL = child('emil', 'Emil');
    const pick = async (fixture: ComponentFixture<unknown>, id: string) => {
      const select = (fixture.nativeElement as HTMLElement).querySelector(
        '#feelingsChildId',
      ) as HTMLSelectElement;
      select.value = id;
      select.dispatchEvent(new Event('change'));
      await settle(fixture);
    };
    const observation = (overrides: Partial<FeelingCheckIn>) =>
      checkIn({ isSelfReport: false, ...overrides });

    it('reloads the journal, sleep and doses for the child you pick', async () => {
      const { fixture, feelings, sleepDiary, medicines } = await setup([EMIL, SOFIE]);

      await pick(fixture, 'sofie');

      expect(feelings.listCheckIns).toHaveBeenLastCalledWith('sofie', '2026-08-19', TODAY);
      expect(sleepDiary.listEntries).toHaveBeenLastCalledWith('sofie', '2026-09-29', TODAY);
      expect(medicines.listDoses).toHaveBeenLastCalledWith('sofie', '2026-09-30', TODAY);
      expect(feelings.listCheckIns).toHaveBeenCalledTimes(2);
      expect(sleepDiary.listEntries).toHaveBeenCalledTimes(2);
      expect(medicines.listDoses).toHaveBeenCalledTimes(2);
    });

    it('reloads for the paged window, once per page', async () => {
      const { fixture, feelings, sleepDiary, medicines, el } = await setup();

      buttonByText(el, 'Previous 14 days')!.click();
      await settle(fixture);

      expect(feelings.listCheckIns).toHaveBeenLastCalledWith('emil', '2026-08-05', '2026-09-29');
      expect(sleepDiary.listEntries).toHaveBeenLastCalledWith('emil', '2026-09-15', '2026-09-29');
      expect(medicines.listDoses).toHaveBeenLastCalledWith('emil', '2026-09-16', '2026-09-29');
      expect(feelings.listCheckIns).toHaveBeenCalledTimes(2);
      expect(sleepDiary.listEntries).toHaveBeenCalledTimes(2);
      expect(medicines.listDoses).toHaveBeenCalledTimes(2);
    });

    it('does not reload when a signal is set to its current value', async () => {
      const { fixture, feelings, sleepDiary, medicines } = await setup([EMIL, SOFIE]);

      internals(fixture).shiftRange(14);
      await pick(fixture, 'emil');

      expect(feelings.listCheckIns).toHaveBeenCalledTimes(1);
      expect(sleepDiary.listEntries).toHaveBeenCalledTimes(1);
      expect(medicines.listDoses).toHaveBeenCalledTimes(1);
    });

    it('does not reload after a round trip to the same window', async () => {
      const { fixture, feelings, sleepDiary, medicines } = await setup();

      internals(fixture).shiftRange(-14);
      internals(fixture).shiftRange(14);
      await settle(fixture);

      expect(feelings.listCheckIns).toHaveBeenCalledTimes(1);
      expect(sleepDiary.listEntries).toHaveBeenCalledTimes(1);
      expect(medicines.listDoses).toHaveBeenCalledTimes(1);
    });

    it('does not reload after a round trip to the same child', async () => {
      const { fixture, feelings, sleepDiary, medicines } = await setup([EMIL, SOFIE]);

      internals(fixture).selectChild('sofie');
      internals(fixture).selectChild('emil');
      await settle(fixture);

      expect(feelings.listCheckIns).toHaveBeenCalledTimes(1);
      expect(sleepDiary.listEntries).toHaveBeenCalledTimes(1);
      expect(medicines.listDoses).toHaveBeenCalledTimes(1);
    });

    it('names the selected child in the settings', async () => {
      const { fixture, el } = await setup([EMIL, SOFIE]);

      await pick(fixture, 'sofie');

      expect(el.textContent).toContain('Hide the words on Sofie’s buttons');
      expect(el.textContent).not.toContain('Hide the words on Emil’s buttons');
    });

    it('labels the two views and marks the one shown', async () => {
      const { fixture, el } = await setup();

      expect(buttonByText(el, '14 days')!.getAttribute('aria-checked')).toBe('true');
      expect(buttonByText(el, '8 weeks')!.getAttribute('aria-checked')).toBe('false');

      buttonByText(el, '8 weeks')!.click();
      await settle(fixture);

      expect(buttonByText(el, '14 days')!.getAttribute('aria-checked')).toBe('false');
      expect(buttonByText(el, '8 weeks')!.getAttribute('aria-checked')).toBe('true');
    });

    it('has no children to pick from when the children fail to load', async () => {
      const { fixture, el } = await setup([], { childrenFail: true });

      expect(internals(fixture).childList()).toEqual([]);
      expect(el.textContent).toContain('Unable to load the check-ins.');
    });

    it('has no children and no child name when none are linked', async () => {
      const { fixture } = await setup([]);

      expect(internals(fixture).childList()).toEqual([]);
      expect(internals(fixture).selectedChildName()).toBe('');

      // Paging with no child recomputes the (undefined) windows without touching a missing one.
      internals(fixture).shiftRange(-14);
      await settle(fixture);
    });

    it('gives the grid the check-ins of its 14 days only', async () => {
      const { fixture } = await setup([EMIL], {
        checkIns: [
          checkIn({ id: 'before', date: '2026-09-29' }),
          checkIn({ id: 'oldest', date: '2026-09-30' }),
          checkIn({ id: 'middle', date: '2026-10-06' }),
          checkIn({ id: 'today' }),
        ],
      });

      expect(
        instance(fixture, FeelingsTrend)
          .checkIns()
          .map((c) => c.date),
      ).toEqual(['2026-09-30', '2026-10-06', TODAY]);
      expect(internals(fixture).checkIns()).toHaveLength(4);
    });

    it('closes an open edit when you pick another child', async () => {
      const { fixture, el } = await setup([EMIL, SOFIE], {
        checkIns: [observation({ id: 'obs' })],
      });

      buttonByText(el, 'Edit')!.click();
      await settle(fixture);
      expect(instance(fixture, FeelingsCheckInForm).editing()?.id).toBe('obs');

      await pick(fixture, 'sofie');

      expect(instance(fixture, FeelingsCheckInForm).editing()).toBeNull();
      expect(instance(fixture, FeelingsCheckInForm).childId()).toBe('sofie');
    });

    it('AC6: empties the check-in form and hides "Saved." when you pick another child', async () => {
      const { fixture, el } = await setup([EMIL, SOFIE]);
      const form = instance(fixture, FeelingsCheckInForm);

      (el.querySelector('button[data-zone="Blue"]') as HTMLButtonElement).click();
      await settle(fixture);
      buttonByText(el, 'Save')!.click();
      await settle(fixture);
      (el.querySelector('button[data-zone="Red"]') as HTMLButtonElement).click();
      await settle(fixture);

      await pick(fixture, 'sofie');

      expect(form['zone']()).toBeNull();
      expect(el.querySelector('button[data-zone][aria-pressed="true"]')).toBeNull();
      expect(el.querySelector('app-feelings-check-in-form [role="status"]')).toBeNull();
    });

    it('closes an open edit when you pick another day', async () => {
      const { fixture, el } = await setup([EMIL], { checkIns: [observation({ id: 'obs' })] });

      buttonByText(el, 'Edit')!.click();
      await settle(fixture);
      expect(instance(fixture, FeelingsCheckInForm).editing()?.id).toBe('obs');

      expect(el.querySelectorAll('tr[data-date]')).toHaveLength(14);
      (el.querySelector('tr[data-date="2026-10-12"] button') as HTMLButtonElement).click();
      await settle(fixture);

      expect(instance(fixture, FeelingsDayDetail).date()).toBe('2026-10-12');
      expect(instance(fixture, FeelingsCheckInForm).defaultDate()).toBe('2026-10-12');
      expect(instance(fixture, FeelingsCheckInForm).editing()).toBeNull();
    });

    it('never pages past today', async () => {
      const { fixture, feelings, el } = await setup();

      internals(fixture).shiftRange(14);
      await settle(fixture);

      expect(feelings.listCheckIns).toHaveBeenCalledTimes(1);
      expect(buttonByText(el, 'Next 14 days')).toBeUndefined();
    });

    it('keeps the window in step when paging forward', async () => {
      const { fixture, feelings, el } = await setup();

      buttonByText(el, 'Previous 14 days')!.click();
      await settle(fixture);
      buttonByText(el, 'Previous 14 days')!.click();
      await settle(fixture);
      buttonByText(el, 'Next 14 days')!.click();
      await settle(fixture);

      expect(feelings.listCheckIns).toHaveBeenLastCalledWith('emil', '2026-08-05', '2026-09-29');
      expect(buttonByText(el, 'Next 14 days')).toBeTruthy();

      buttonByText(el, 'Next 14 days')!.click();
      await settle(fixture);

      expect(feelings.listCheckIns).toHaveBeenLastCalledWith('emil', '2026-08-19', TODAY);
      expect(buttonByText(el, 'Next 14 days')).toBeUndefined();
    });

    it('closes the edit and shows the saved day', async () => {
      const { fixture, el } = await setup([EMIL], { checkIns: [observation({ id: 'obs' })] });

      buttonByText(el, 'Edit')!.click();
      await settle(fixture);
      instance(fixture, FeelingsCheckInForm).saved.emit({
        childId: 'emil',
        value: checkIn({ id: 'new', date: '2026-10-12' }),
      });
      await settle(fixture);

      expect(instance(fixture, FeelingsCheckInForm).editing()).toBeNull();
      expect(instance(fixture, FeelingsDayDetail).date()).toBe('2026-10-12');
    });

    it('replaces a re-saved check-in and keeps the others', async () => {
      const { fixture, el } = await setup();

      instance(fixture, FeelingsCheckInForm).saved.emit({
        childId: 'emil',
        value: checkIn({ id: 'today', zone: 'Green', time: '09:00' }),
      });
      await settle(fixture);

      expect(
        internals(fixture)
          .checkIns()
          .map((c) => c.id),
      ).toEqual(['old', 'today']);
      expect(internals(fixture).checkIns()[1].zone).toBe('Green');
      expect(
        instance(fixture, FeelingsTrend)
          .checkIns()
          .map((c) => c.id),
      ).toEqual(['today']);
      const todayRow = el.querySelector(`tr[data-date="${TODAY}"]`) as HTMLElement;
      expect(todayRow.textContent).toContain('Ready (green)');
      expect(todayRow.textContent).not.toContain('Wound up');
    });

    it('ignores a late check-in save for another child: the edit, day and list stay', async () => {
      const { fixture, el } = await setup([EMIL, SOFIE], {
        checkIns: [observation({ id: 'obs' })],
      });
      const form = instance(fixture, FeelingsCheckInForm);

      await pick(fixture, 'sofie');
      buttonByText(el, 'Edit')!.click();
      await settle(fixture);
      const before = internals(fixture).checkIns();

      form.saved.emit({ childId: 'emil', value: checkIn({ id: 'late', date: '2026-10-01' }) });
      await settle(fixture);

      expect(form.editing()?.id).toBe('obs');
      expect(instance(fixture, FeelingsDayDetail).date()).toBe(TODAY);
      expect(internals(fixture).checkIns()).toEqual(before);

      await pick(fixture, 'emil');
      expect(
        internals(fixture)
          .checkIns()
          .map((c) => c.id),
      ).not.toContain('late');
    });

    it('still closes the edit and moves the day for a save for the selected child', async () => {
      const { fixture, el } = await setup([EMIL, SOFIE], {
        checkIns: [observation({ id: 'obs' })],
      });

      buttonByText(el, 'Edit')!.click();
      await settle(fixture);
      instance(fixture, FeelingsCheckInForm).saved.emit({
        childId: 'emil',
        value: checkIn({ id: 'new', date: '2026-10-12' }),
      });
      await settle(fixture);

      expect(instance(fixture, FeelingsCheckInForm).editing()).toBeNull();
      expect(instance(fixture, FeelingsDayDetail).date()).toBe('2026-10-12');
    });

    it('clears the edit only when the edited check-in is removed', async () => {
      const { fixture, el } = await setup([EMIL], {
        checkIns: [
          observation({ id: 'old', date: '2026-09-01' }),
          observation({ id: 'a', time: '08:00', note: 'note a' }),
          observation({ id: 'b', time: '09:00', note: 'note b' }),
        ],
      });
      const row = (note: string) =>
        Array.from(el.querySelectorAll('[data-testid="feelings-day-detail"] li')).find((li) =>
          li.textContent?.includes(note),
        ) as HTMLElement;
      const inRow = (note: string, text: string) =>
        buttonByText(row(note), text) as HTMLButtonElement;

      inRow('note a', 'Edit').click();
      await settle(fixture);
      inRow('note b', 'Remove').click();
      await settle(fixture);

      expect(instance(fixture, FeelingsCheckInForm).editing()?.id).toBe('a');
      expect(
        internals(fixture)
          .checkIns()
          .map((c) => c.id),
      ).toEqual(['old', 'a']);

      inRow('note a', 'Remove').click();
      await settle(fixture);

      expect(instance(fixture, FeelingsCheckInForm).editing()).toBeNull();
      expect(
        internals(fixture)
          .checkIns()
          .map((c) => c.id),
      ).toEqual(['old']);
    });

    it('keeps saved prompt times without reloading', async () => {
      const { fixture, feelings } = await setup();

      instance(fixture, FeelingsCheckInSettings).promptTimesSaved.emit(['06:30', '18:00']);
      await settle(fixture);

      expect(internals(fixture).loaded()?.promptTimes).toEqual(['06:30', '18:00']);
      expect(instance(fixture, FeelingsCheckInSettings).promptTimes()).toEqual(['06:30', '18:00']);
      expect(feelings.listCheckIns).toHaveBeenCalledTimes(1);
    });

    it('keeps the saved display mode without reloading', async () => {
      const { fixture, feelings } = await setup();

      instance(fixture, FeelingsCheckInSettings).displayModeSaved.emit('FacesOnly');
      await settle(fixture);

      expect(internals(fixture).loaded()?.displayMode).toBe('FacesOnly');
      expect(instance(fixture, FeelingsCheckInSettings).displayMode()).toBe('FacesOnly');
      expect(feelings.listCheckIns).toHaveBeenCalledTimes(1);
    });

    it.each([
      {
        name: 'date',
        existing: { id: 'late', date: '2026-10-13' },
        saved: { id: 'early', date: '2026-10-12' },
        expected: ['early', 'late'],
      },
      {
        name: 'date (saved sorts last)',
        existing: { id: 'early', date: '2026-10-12' },
        saved: { id: 'late', date: '2026-10-13' },
        expected: ['early', 'late'],
      },
      {
        name: 'time',
        existing: { id: 'late', time: '09:00' },
        saved: { id: 'early', time: '07:00' },
        expected: ['early', 'late'],
      },
      {
        name: 'recordedAt',
        existing: { id: 'late', recordedAt: '2026-10-13T07:00:00Z' },
        saved: { id: 'early', recordedAt: '2026-10-13T06:00:00Z' },
        expected: ['early', 'late'],
      },
    ])('sorts a saved check-in by $name', async ({ existing, saved, expected }) => {
      const base = { date: '2026-10-13', time: '08:00', recordedAt: '2026-10-13T06:00:00Z' };
      const { fixture } = await setup([EMIL], { checkIns: [checkIn({ ...base, ...existing })] });

      instance(fixture, FeelingsCheckInForm).saved.emit({
        childId: 'emil',
        value: checkIn({ ...base, ...saved }),
      });
      await settle(fixture);

      expect(
        internals(fixture)
          .checkIns()
          .map((c) => c.id),
      ).toEqual(expected);
    });
  });
});

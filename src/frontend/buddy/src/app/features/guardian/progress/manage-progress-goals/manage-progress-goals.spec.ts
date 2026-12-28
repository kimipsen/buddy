import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { ChildSummary, GuardiansService } from '../../../../core/guardians.service';
import { GoalPost, ProgressService, ProgressSummary } from '../../../../core/progress.service';
import { ManageProgressGoals } from './manage-progress-goals';

describe('ManageProgressGoals', () => {
  function child(overrides: Partial<ChildSummary> = {}): ChildSummary {
    return {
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
      id: 'child-1',
      name: { givenName: 'Sam', familyName: 'Kid' },
      guardianLinkId: 'link-1',
      kind: 'Parent',
      language: 'en',
      timeZoneId: 'UTC',
      ...overrides,
    };
  }

  function summary(overrides: Partial<ProgressSummary> = {}): ProgressSummary {
    return {
      totalStars: 0,
      unlockedMilestones: [],
      displayIcon: '🌱',
      nextGoalThreshold: 5,
      nextGoalIcon: '🌱',
      spendableStars: 0,
      spentStars: 0,
      rewards: [],
      rewardRequests: [],
      goalPosts: [
        { threshold: 5, icon: '🌱', label: '' },
        { threshold: 10, icon: '🌿', label: '' },
      ],
      ...overrides,
    };
  }

  interface Stubs {
    guardians?: Partial<GuardiansService>;
    progress?: Partial<ProgressService>;
  }

  async function setup(stubs: Stubs = {}) {
    const guardiansStub: Partial<GuardiansService> = {
      listMyChildren: vi.fn(async () => [child()]),
      ...stubs.guardians,
    };
    const progressStub: Partial<ProgressService> = {
      getChildProgress: vi.fn(async () => summary()),
      configureGoalPosts: vi.fn(async (_childId: string, goalPosts: GoalPost[]) =>
        summary({ goalPosts }),
      ),
      ...stubs.progress,
    };

    await TestBed.configureTestingModule({
      imports: [ManageProgressGoals],
      providers: [
        { provide: GuardiansService, useValue: guardiansStub },
        { provide: ProgressService, useValue: progressStub },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ManageProgressGoals);

    return { fixture, guardians: guardiansStub, progress: progressStub };
  }

  // Mirrors manage-medicines.spec.ts's settle() -- loadChildren chains loadGoalPosts before the
  // signals driving the template settle.
  async function settle(fixture: {
    detectChanges: () => void;
    whenStable: () => Promise<boolean>;
  }) {
    fixture.detectChanges();

    for (let i = 0; i < 10; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  }

  function findButtonByText(compiled: HTMLElement, text: string): HTMLButtonElement | undefined {
    return Array.from(compiled.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === text,
    );
  }

  function setInputValue(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  function rowInputs(
    compiled: HTMLElement,
    index: number,
  ): { threshold: HTMLInputElement; icon: HTMLInputElement; label: HTMLInputElement } {
    return {
      threshold: compiled.querySelector<HTMLInputElement>(`input[name="goalThreshold${index}"]`)!,
      icon: compiled.querySelector<HTMLInputElement>(`input[name="goalIcon${index}"]`)!,
      label: compiled.querySelector<HTMLInputElement>(`input[name="goalLabel${index}"]`)!,
    };
  }

  const twoChildren = vi.fn(async () => [
    child({ id: 'child-1' }),
    child({ id: 'child-2', name: { givenName: 'Alex', familyName: 'Kid' } }),
  ]);

  async function selectChild(
    fixture: { nativeElement: unknown; detectChanges: () => void },
    childId: string,
  ): Promise<void> {
    const select = (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
      '#selectedChildId',
    )!;
    select.value = childId;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  it('shows the loading message before children resolve', async () => {
    const { fixture } = await setup();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Loading goal posts');
  });

  it('shows the no-children message when the guardian has no linked children', async () => {
    const { fixture } = await setup({ guardians: { listMyChildren: vi.fn(async () => []) } });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain(
      'Link a child from Settings before configuring goal posts.',
    );
  });

  it('shows a translated error when loading children fails', async () => {
    const { fixture } = await setup({
      guardians: { listMyChildren: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });
    await settle(fixture);

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Unable to load goal posts.',
    );
  });

  it('loads the selected child’s current goal posts into editable rows', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const first = rowInputs(compiled, 0);
    const second = rowInputs(compiled, 1);

    expect(first.threshold.value).toBe('5');
    expect(first.icon.value).toBe('🌱');
    expect(second.threshold.value).toBe('10');
    expect(second.icon.value).toBe('🌿');
  });

  it('adds and removes goal post rows', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelectorAll('input[type="number"]')).toHaveLength(2);

    findButtonByText(compiled, '+ Add another goal')!.click();
    fixture.detectChanges();
    expect(compiled.querySelectorAll('input[type="number"]')).toHaveLength(3);

    findButtonByText(compiled, 'Remove')!.click();
    fixture.detectChanges();
    expect(compiled.querySelectorAll('input[type="number"]')).toHaveLength(2);
  });

  it('disables save until every row has a positive threshold and a non-empty icon', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const submit = findButtonByText(compiled, 'Save goal posts')!;
    expect(submit.disabled).toBe(false);

    setInputValue(rowInputs(compiled, 0).icon, '');
    fixture.detectChanges();
    expect(submit.disabled).toBe(true);

    setInputValue(rowInputs(compiled, 0).icon, '🥇');
    fixture.detectChanges();
    expect(submit.disabled).toBe(false);

    setInputValue(rowInputs(compiled, 1).threshold, '0');
    fixture.detectChanges();
    expect(submit.disabled).toBe(true);
  });

  it('saves the edited rows, parsing thresholds and sending empty labels as empty strings', async () => {
    const { fixture, progress } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    setInputValue(rowInputs(compiled, 0).threshold, '3');
    fixture.detectChanges();

    findButtonByText(compiled, 'Save goal posts')!.click();
    await settle(fixture);

    expect(progress.configureGoalPosts).toHaveBeenCalledWith('child-1', [
      { threshold: 3, icon: '🌱', label: '' },
      { threshold: 10, icon: '🌿', label: '' },
    ]);
    expect(compiled.textContent).toContain('Goal posts saved.');
  });

  it('replaces the rows with the newly selected child’s goal posts and saves for that child', async () => {
    const { fixture, progress } = await setup({
      guardians: {
        listMyChildren: vi.fn(async () => [
          child({ id: 'child-1' }),
          child({ id: 'child-2', name: { givenName: 'Alex', familyName: 'Kid' } }),
        ]),
      },
      progress: {
        getChildProgress: vi.fn(async (childId: string) =>
          childId === 'child-2'
            ? summary({ goalPosts: [{ threshold: 20, icon: '🌳', label: 'Tree' }] })
            : summary(),
        ),
      },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(rowInputs(compiled, 0).threshold.value).toBe('5');

    const select = compiled.querySelector<HTMLSelectElement>('#selectedChildId')!;
    select.value = 'child-2';
    select.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(progress.getChildProgress).toHaveBeenLastCalledWith('child-2');
    expect(compiled.querySelectorAll('input[type="number"]')).toHaveLength(1);
    expect(rowInputs(compiled, 0).threshold.value).toBe('20');
    expect(rowInputs(compiled, 0).icon.value).toBe('🌳');

    findButtonByText(compiled, 'Save goal posts')!.click();
    await settle(fixture);

    expect(progress.configureGoalPosts).toHaveBeenCalledWith('child-2', [
      { threshold: 20, icon: '🌳', label: 'Tree' },
    ]);
  });

  it('keeps the newly selected child’s goal posts when a save for the previous child resolves late', async () => {
    let resolveSave!: (summary: ProgressSummary) => void;
    const { fixture, progress } = await setup({
      guardians: {
        listMyChildren: vi.fn(async () => [
          child({ id: 'child-1' }),
          child({ id: 'child-2', name: { givenName: 'Alex', familyName: 'Kid' } }),
        ]),
      },
      progress: {
        getChildProgress: vi.fn(async (childId: string) =>
          childId === 'child-2'
            ? summary({ goalPosts: [{ threshold: 20, icon: '🌳', label: 'Tree' }] })
            : summary(),
        ),
        configureGoalPosts: vi.fn(
          () => new Promise<ProgressSummary>((resolve) => (resolveSave = resolve)),
        ),
      },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Save goal posts')!.click();
    await settle(fixture);

    const select = compiled.querySelector<HTMLSelectElement>('#selectedChildId')!;
    select.value = 'child-2';
    select.dispatchEvent(new Event('change'));
    await settle(fixture);

    resolveSave(
      summary({
        goalPosts: [
          { threshold: 5, icon: '🌱', label: '' },
          { threshold: 10, icon: '🌿', label: '' },
        ],
      }),
    );
    await settle(fixture);

    expect(compiled.querySelectorAll('input[type="number"]')).toHaveLength(1);
    expect(rowInputs(compiled, 0).threshold.value).toBe('20');
    expect(compiled.textContent).not.toContain('Goal posts saved.');

    findButtonByText(compiled, 'Save goal posts')!.click();
    await settle(fixture);

    expect(progress.configureGoalPosts).toHaveBeenLastCalledWith('child-2', [
      { threshold: 20, icon: '🌳', label: 'Tree' },
    ]);
  });

  it('does not show a failed save for the previous child once another child is selected', async () => {
    let rejectSave!: (error: Error) => void;
    const { fixture } = await setup({
      guardians: {
        listMyChildren: vi.fn(async () => [
          child({ id: 'child-1' }),
          child({ id: 'child-2', name: { givenName: 'Alex', familyName: 'Kid' } }),
        ]),
      },
      progress: {
        configureGoalPosts: vi.fn(
          () => new Promise<ProgressSummary>((_resolve, reject) => (rejectSave = reject)),
        ),
      },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Save goal posts')!.click();
    await settle(fixture);

    const select = compiled.querySelector<HTMLSelectElement>('#selectedChildId')!;
    select.value = 'child-2';
    select.dispatchEvent(new Event('change'));
    await settle(fixture);

    rejectSave(new Error('boom'));
    await settle(fixture);

    expect(compiled.textContent).not.toContain('Unable to save goal posts.');
    expect(findButtonByText(compiled, 'Save goal posts')!.disabled).toBe(false);
  });

  it('shows a translated error and keeps editing when saving fails', async () => {
    const { fixture } = await setup({
      progress: { configureGoalPosts: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Save goal posts')!.click();
    await settle(fixture);

    expect(compiled.textContent).toContain('Unable to save goal posts.');
    expect(compiled.textContent).not.toContain('Goal posts saved.');
  });

  it('shows neither a load error nor a saved message after a successful load', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).not.toContain('Unable to load goal posts.');
    expect(text).not.toContain('Goal posts saved.');
  });

  it('shows a translated error when only loading the child’s goal posts fails', async () => {
    const { fixture } = await setup({
      progress: { getChildProgress: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Unable to load goal posts.');
    expect(findButtonByText(compiled, 'Save goal posts')).toBeDefined();
  });

  it('clears a failed save when another child is selected', async () => {
    const { fixture } = await setup({
      guardians: { listMyChildren: twoChildren },
      progress: { configureGoalPosts: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Save goal posts')!.click();
    await settle(fixture);
    expect(compiled.textContent).toContain('Unable to save goal posts.');

    await selectChild(fixture, 'child-2');
    await settle(fixture);
    expect(compiled.textContent).not.toContain('Unable to save goal posts.');
  });

  it('adds a blank row with the default seed icon', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, '+ Add another goal')!.click();
    await settle(fixture);

    const added = rowInputs(compiled, 2);
    expect(added.icon.value).toBe('🌱');
    expect(added.label.value).toBe('');
    expect(added.threshold.value).toBe('');
  });

  it.each<[string, (compiled: HTMLElement) => void]>([
    ['add a row', (compiled) => findButtonByText(compiled, '+ Add another goal')!.click()],
    ['remove a row', (compiled) => findButtonByText(compiled, 'Remove')!.click()],
    ['edit a threshold', (compiled) => setInputValue(rowInputs(compiled, 0).threshold, '8')],
    ['edit an icon', (compiled) => setInputValue(rowInputs(compiled, 0).icon, '🥇')],
    ['edit a label', (compiled) => setInputValue(rowInputs(compiled, 0).label, 'Tree')],
  ])('hides the saved message after any edit: %s', async (_name, action) => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Save goal posts')!.click();
    await settle(fixture);
    expect(compiled.textContent).toContain('Goal posts saved.');

    action(compiled);
    fixture.detectChanges();

    expect(compiled.textContent).not.toContain('Goal posts saved.');
  });

  it('edits only the icon of the row that was changed', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    setInputValue(rowInputs(compiled, 1).icon, '🌟');
    await settle(fixture);

    expect(rowInputs(compiled, 1).icon.value).toBe('🌟');
    expect(rowInputs(compiled, 0).icon.value).toBe('🌱');
  });

  it('edits only the label of the row that was changed and saves it', async () => {
    const { fixture, progress } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    setInputValue(rowInputs(compiled, 1).label, 'Tree');
    await settle(fixture);

    expect(rowInputs(compiled, 0).label.value).toBe('');
    expect(rowInputs(compiled, 1).label.value).toBe('Tree');

    findButtonByText(compiled, 'Save goal posts')!.click();
    await settle(fixture);

    expect(progress.configureGoalPosts).toHaveBeenCalledWith('child-1', [
      { threshold: 5, icon: '🌱', label: '' },
      { threshold: 10, icon: '🌿', label: 'Tree' },
    ]);
  });

  it('disables save when no rows are left', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Remove')!.click();
    fixture.detectChanges();
    findButtonByText(compiled, 'Remove')!.click();
    fixture.detectChanges();

    expect(compiled.querySelectorAll('input[type="number"]')).toHaveLength(0);
    expect(findButtonByText(compiled, 'Save goal posts')!.disabled).toBe(true);
  });

  it('disables save when an icon is only whitespace', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    setInputValue(rowInputs(compiled, 0).icon, '   ');
    fixture.detectChanges();

    expect(findButtonByText(compiled, 'Save goal posts')!.disabled).toBe(true);
  });

  it('trims the icon and label before saving', async () => {
    const { fixture, progress } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    setInputValue(rowInputs(compiled, 0).icon, ' 🥇 ');
    setInputValue(rowInputs(compiled, 0).label, '  Tree  ');
    fixture.detectChanges();

    findButtonByText(compiled, 'Save goal posts')!.click();
    await settle(fixture);

    expect(progress.configureGoalPosts).toHaveBeenCalledWith('child-1', [
      { threshold: 5, icon: '🥇', label: 'Tree' },
      { threshold: 10, icon: '🌿', label: '' },
    ]);
  });

  it('shows the server’s version of the goal posts after saving', async () => {
    const { fixture } = await setup({
      progress: {
        configureGoalPosts: vi.fn(async () =>
          summary({ goalPosts: [{ threshold: 7, icon: '⭐', label: 'Server' }] }),
        ),
      },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Save goal posts')!.click();
    await settle(fixture);

    expect(compiled.querySelectorAll('input[type="number"]')).toHaveLength(1);
    expect(rowInputs(compiled, 0).threshold.value).toBe('7');
    expect(rowInputs(compiled, 0).icon.value).toBe('⭐');
    expect(rowInputs(compiled, 0).label.value).toBe('Server');
    expect(compiled.textContent).toContain('Goal posts saved.');
  });
});

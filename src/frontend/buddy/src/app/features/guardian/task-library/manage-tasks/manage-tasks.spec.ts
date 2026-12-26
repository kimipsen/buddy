import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { ChildSummary, GuardiansService } from '../../../../core/guardians.service';
import {
  Subtask,
  TaskLibraryService,
  TaskTemplate,
  TaskTemplateDetails,
} from '../../../../core/task-library.service';
import { ManageTasks, isArchivedExpired } from './manage-tasks';

describe('ManageTasks', () => {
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

  function subtask(overrides: Partial<Subtask> = {}): Subtask {
    return {
      id: 'subtask-1',
      title: 'Brush teeth',
      icon: '🪥',
      durationMinutes: 5,
      weekdays: [],
      ...overrides,
    };
  }

  function template(overrides: Partial<TaskTemplate> = {}): TaskTemplate {
    return {
      id: 'template-1',
      name: 'Get ready for school',
      icon: '🎒',
      color: '#6366f1',
      subtasks: [],
      totalDurationMinutes: 0,
      isArchived: false,
      archivedAt: null,
      createdBy: 'guardian-1',
      lastModifiedBy: 'guardian-1',
      kind: 'Routine',
      eveningBeforeFrom: null,
      suggestions: [],
      ...overrides,
    };
  }

  function daysAgo(days: number): string {
    return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  }

  function archivedToggle(compiled: HTMLElement): HTMLButtonElement | null {
    return compiled.querySelector('button[role="switch"][aria-label="Show archived"]');
  }

  interface SetupOptions {
    requestedChildId?: string;
    initialTemplates?: TaskTemplate[];
    guardians?: Partial<GuardiansService>;
    taskLibrary?: Partial<TaskLibraryService>;
  }

  // Mirrors TaskLibraryService's real signal-mutation semantics (listTaskTemplates replaces,
  // createTaskTemplate appends, archiveTaskTemplate marks-not-removes, subtask mutations replace
  // the owning template) so the component -- which reads `taskLibrary.templates()` directly --
  // behaves under test the same way it does against the real service. Same approach as
  // manage-meals.spec.ts's mealplansStub.
  async function setup(options: SetupOptions = {}) {
    const templatesState: WritableSignal<TaskTemplate[]> = signal(options.initialTemplates ?? []);

    function replace(updated: TaskTemplate): TaskTemplate {
      templatesState.update((current) =>
        current.map((existing) => (existing.id === updated.id ? updated : existing)),
      );
      return updated;
    }

    const taskLibraryStub: Partial<TaskLibraryService> = {
      templates: templatesState.asReadonly(),
      listTaskTemplates: vi.fn(async () => templatesState()),
      createTaskTemplate: vi.fn(async (_childId: string, request: TaskTemplateDetails) => {
        const created = template({
          id: `template-created-${templatesState().length + 1}`,
          ...request,
        });
        templatesState.update((current) => [...current, created]);
        return created;
      }),
      updateTaskTemplate: vi.fn(async (templateId: string, request: TaskTemplateDetails) => {
        return replace({ ...templatesState().find((t) => t.id === templateId)!, ...request });
      }),
      archiveTaskTemplate: vi.fn(async (templateId: string) => {
        templatesState.update((current) =>
          current.map((t) =>
            t.id === templateId
              ? { ...t, isArchived: true, archivedAt: new Date().toISOString() }
              : t,
          ),
        );
      }),
      addSubtask: vi.fn(
        async (templateId: string, title: string, icon: string | null, durationMinutes: number) => {
          const current = templatesState().find((t) => t.id === templateId)!;
          const added = subtask({
            id: `subtask-created-${current.subtasks.length + 1}`,
            title,
            icon,
            durationMinutes,
          });
          const subtasks = [...current.subtasks, added];
          return replace({
            ...current,
            subtasks,
            totalDurationMinutes: subtasks.reduce((sum, s) => sum + s.durationMinutes, 0),
          });
        },
      ),
      updateSubtask: vi.fn(
        async (
          templateId: string,
          subtaskId: string,
          title: string,
          icon: string | null,
          durationMinutes: number,
        ) => {
          const current = templatesState().find((t) => t.id === templateId)!;
          const subtasks = current.subtasks.map((s) =>
            s.id === subtaskId ? { ...s, title, icon, durationMinutes } : s,
          );
          return replace({
            ...current,
            subtasks,
            totalDurationMinutes: subtasks.reduce((sum, s) => sum + s.durationMinutes, 0),
          });
        },
      ),
      removeSubtask: vi.fn(async (templateId: string, subtaskId: string) => {
        const current = templatesState().find((t) => t.id === templateId)!;
        const subtasks = current.subtasks.filter((s) => s.id !== subtaskId);
        replace({
          ...current,
          subtasks,
          totalDurationMinutes: subtasks.reduce((sum, s) => sum + s.durationMinutes, 0),
        });
      }),
      setChecklistOptions: vi.fn(async (templateId: string, eveningBeforeFrom: string | null) =>
        replace({ ...templatesState().find((t) => t.id === templateId)!, eveningBeforeFrom }),
      ),
      copyTaskTemplate: vi.fn(async (templateId: string) => ({
        ...templatesState().find((t) => t.id === templateId)!,
        id: 'template-copy',
      })),
      reorderSubtasks: vi.fn(async (templateId: string, newOrder: string[]) => {
        const current = templatesState().find((t) => t.id === templateId)!;
        const byId = new Map(current.subtasks.map((s) => [s.id, s]));
        const subtasks = newOrder.map((id) => byId.get(id)!);
        return replace({ ...current, subtasks });
      }),
      ...options.taskLibrary,
    };

    const guardiansStub: Partial<GuardiansService> = {
      listMyChildren: vi.fn(async () => [child()]),
      ...options.guardians,
    };

    await TestBed.configureTestingModule({
      imports: [ManageTasks],
      providers: [
        { provide: TaskLibraryService, useValue: taskLibraryStub },
        { provide: GuardiansService, useValue: guardiansStub },
        ...(options.requestedChildId
          ? [
              {
                provide: ActivatedRoute,
                useValue: {
                  snapshot: {
                    queryParamMap: convertToParamMap({ child: options.requestedChildId }),
                  },
                },
              },
            ]
          : []),
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ManageTasks);

    return { fixture, taskLibrary: taskLibraryStub, guardians: guardiansStub, templatesState };
  }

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

  function templateNameInput(compiled: HTMLElement): HTMLInputElement {
    return compiled.querySelector('input[name="templateName"]')!;
  }

  function templateIconInput(compiled: HTMLElement): HTMLInputElement {
    return compiled.querySelector('input[name="templateIcon"]')!;
  }

  function subtaskTitleInput(compiled: HTMLElement): HTMLInputElement {
    return compiled.querySelector('input[name="newSubtaskTitle"]')!;
  }

  function subtaskDurationInput(compiled: HTMLElement): HTMLInputElement {
    return compiled
      .querySelector('form input[name="newSubtaskTitle"]')!
      .closest('form')!
      .querySelector('app-stepper input[type="number"]')!;
  }

  function selectsOutsideForm(compiled: HTMLElement): HTMLSelectElement[] {
    return Array.from(compiled.querySelectorAll<HTMLSelectElement>('select')).filter(
      (select) => !select.closest('form'),
    );
  }

  const twoChildren = [
    child({ id: 'child-1', name: { givenName: 'Emil', familyName: 'Kid' } }),
    child({ id: 'child-2', name: { givenName: 'Ida', familyName: 'Kid' } }),
  ];

  const threeChildren = [
    ...twoChildren,
    child({ id: 'child-3', name: { givenName: 'Noah', familyName: 'Kid' } }),
  ];

  function checklist(overrides: Partial<TaskTemplate> = {}): TaskTemplate {
    return template({
      id: 'bag-1',
      name: 'School bag',
      kind: 'Checklist',
      eveningBeforeFrom: '17:00',
      subtasks: [
        subtask({ id: 'item-1', title: 'Lunchbox', icon: null, durationMinutes: 0 }),
        subtask({
          id: 'item-2',
          title: 'Gym clothes',
          icon: null,
          durationMinutes: 0,
          weekdays: ['Tuesday', 'Thursday'],
        }),
      ],
      ...overrides,
    });
  }

  function suggestion(
    overrides: Partial<TaskTemplate['suggestions'][number]> = {},
  ): TaskTemplate['suggestions'][number] {
    return {
      id: 'suggestion-1',
      title: 'Recorder',
      weekdays: [],
      suggestedBy: 'child-1',
      status: 'Pending',
      suggestedAt: '2026-10-12T15:00:00Z',
      resolvedAt: null,
      subtaskId: null,
      ...overrides,
    };
  }

  // Several handlers and signals are protected and not reachable from the template (a disabled
  // button, a guard the markup makes unreachable, a signal only a fixed picker writes). One typed
  // accessor, rather than `as any` at each use.
  interface ManageTasksInternals {
    moveSubtask(template: TaskTemplate, index: number, direction: -1 | 1): Promise<void>;
    setEveningBefore(template: TaskTemplate, from: string | null): Promise<void>;
    openCopy(template: TaskTemplate): void;
    addSubtask(template: TaskTemplate): Promise<void>;
    saveSubtask(template: TaskTemplate, subtaskId: string): Promise<void>;
    newSubtaskDuration: WritableSignal<number>;
    editSubtaskDuration: WritableSignal<number>;
    editTemplateColor: WritableSignal<string>;
    newTemplateColor: WritableSignal<string>;
  }

  function internals(fixture: ComponentFixture<ManageTasks>): ManageTasksInternals {
    return fixture.componentInstance as unknown as ManageTasksInternals;
  }

  // A promise the test settles by hand, to hold an action in its busy state.
  function deferred<T = void>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  function lastButton(compiled: HTMLElement, text: string): HTMLButtonElement {
    const matches = Array.from(compiled.querySelectorAll<HTMLButtonElement>('button')).filter(
      (button) => button.textContent?.trim() === text,
    );
    return matches[matches.length - 1]!;
  }

  async function switchChild(
    fixture: ComponentFixture<ManageTasks>,
    childId: string,
  ): Promise<void> {
    const select = selectsOutsideForm(fixture.nativeElement as HTMLElement)[0];
    select.value = childId;
    select.dispatchEvent(new Event('change'));
    await settle(fixture);
  }

  describe('loading / empty / error states', () => {
    it('shows the loading message before children resolve', async () => {
      const { fixture } = await setup();
      fixture.detectChanges();

      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Loading task templates',
      );
    });

    it('shows the no-children message when the guardian has no linked children', async () => {
      const { fixture } = await setup({ guardians: { listMyChildren: vi.fn(async () => []) } });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain(
        'Link a child from Settings before building a task library.',
      );
      expect(compiled.querySelector('form')).toBeFalsy();
    });

    it('shows a translated error when loading children fails', async () => {
      const { fixture } = await setup({
        guardians: { listMyChildren: vi.fn(async () => Promise.reject(new Error('boom'))) },
      });
      await settle(fixture);

      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Unable to load children.',
      );
    });

    it('shows the empty state once loading finishes with no templates', async () => {
      const { fixture } = await setup();
      await settle(fixture);

      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'No task templates yet. Add one below.',
      );
    });
  });

  describe('child selection', () => {
    it('does not show a child selector when there is only one child', async () => {
      const { fixture } = await setup();
      await settle(fixture);

      expect(selectsOutsideForm(fixture.nativeElement as HTMLElement)).toHaveLength(0);
    });

    it('loads the first child automatically and requests its templates', async () => {
      const listTaskTemplates = vi.fn(async () => []);
      const { fixture } = await setup({
        guardians: { listMyChildren: vi.fn(async () => [child({ id: 'child-9' })]) },
        taskLibrary: { listTaskTemplates },
      });
      await settle(fixture);

      expect(listTaskTemplates).toHaveBeenCalledWith('child-9');
    });

    it('shows a selector for multiple children and reloads templates when the selection changes', async () => {
      const childA = child({ id: 'child-a' });
      const childB = child({ id: 'child-b' });
      const listTaskTemplates = vi.fn(async () => []);

      const { fixture } = await setup({
        guardians: { listMyChildren: vi.fn(async () => [childA, childB]) },
        taskLibrary: { listTaskTemplates },
      });
      await settle(fixture);

      const select = selectsOutsideForm(fixture.nativeElement as HTMLElement)[0];
      select.value = 'child-b';
      select.dispatchEvent(new Event('change'));
      await settle(fixture);

      expect(listTaskTemplates).toHaveBeenLastCalledWith('child-b');
    });

    it('replaces the first child’s templates with the newly selected child’s and creates for that child', async () => {
      const byChild: Record<string, TaskTemplate[]> = {
        'child-a': [template({ id: 'template-a', name: 'Morning for A' })],
        'child-b': [template({ id: 'template-b', name: 'Evening for B' })],
      };
      const { fixture, taskLibrary, templatesState } = await setup({
        guardians: {
          listMyChildren: vi.fn(async () => [child({ id: 'child-a' }), child({ id: 'child-b' })]),
        },
      });
      taskLibrary.listTaskTemplates = vi.fn(async (childId: string) => {
        templatesState.set(byChild[childId] ?? []);
        return templatesState();
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Morning for A');

      const select = selectsOutsideForm(compiled)[0];
      select.value = 'child-b';
      select.dispatchEvent(new Event('change'));
      await settle(fixture);

      expect(compiled.textContent).toContain('Evening for B');
      expect(compiled.textContent).not.toContain('Morning for A');

      setInputValue(templateNameInput(compiled), 'Bedtime routine');
      fixture.detectChanges();
      compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(taskLibrary.createTaskTemplate).toHaveBeenCalledWith(
        'child-b',
        expect.objectContaining({ name: 'Bedtime routine' }),
      );
    });
  });

  describe('creating while switching child', () => {
    it('does not expand or keep the previous child’s new template when its create resolves after a switch', async () => {
      const byChild: Record<string, TaskTemplate[]> = {
        'child-a': [],
        'child-b': [template({ id: 'template-b', name: 'Evening for B' })],
      };
      let resolveCreate!: () => void;
      const { fixture, taskLibrary, templatesState } = await setup({
        guardians: {
          listMyChildren: vi.fn(async () => [child({ id: 'child-a' }), child({ id: 'child-b' })]),
        },
      });
      taskLibrary.listTaskTemplates = vi.fn(async (childId: string) => {
        templatesState.set(byChild[childId] ?? []);
        return templatesState();
      });
      // Like the real service: the created template is appended to whatever list is loaded then.
      taskLibrary.createTaskTemplate = vi.fn(
        (childId: string, request: TaskTemplateDetails) =>
          new Promise<TaskTemplate>((resolve) => {
            resolveCreate = () => {
              const created = template({ id: 'template-created', ...request });
              byChild[childId] = [...(byChild[childId] ?? []), created];
              templatesState.update((current) => [...current, created]);
              resolve(created);
            };
          }),
      );
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      setInputValue(templateNameInput(compiled), 'Bedtime for A');
      fixture.detectChanges();
      compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle(fixture);

      const select = selectsOutsideForm(compiled)[0];
      select.value = 'child-b';
      select.dispatchEvent(new Event('change'));
      await settle(fixture);

      resolveCreate();
      await settle(fixture);

      expect(taskLibrary.createTaskTemplate).toHaveBeenCalledWith(
        'child-a',
        expect.objectContaining({ name: 'Bedtime for A' }),
      );
      expect(taskLibrary.listTaskTemplates).toHaveBeenLastCalledWith('child-b');
      expect(compiled.textContent).toContain('Evening for B');
      expect(compiled.textContent).not.toContain('Bedtime for A');
      // Nothing expanded: no subtasks panel.
      expect(compiled.textContent).not.toContain('Subtasks');
    });
  });

  describe('template rendering', () => {
    it('renders each template from the shared service signal, with its icon, name, and total duration', async () => {
      const templates = [
        template({ id: 'template-1', name: 'Get ready', icon: '🎒', totalDurationMinutes: 35 }),
        template({ id: 'template-2', name: 'Bedtime', icon: '🌙', totalDurationMinutes: 90 }),
      ];
      const { fixture } = await setup({ initialTemplates: templates });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Get ready');
      expect(compiled.textContent).toContain('🎒');
      expect(compiled.textContent).toContain('35m total');
      expect(compiled.textContent).toContain('Bedtime');
      expect(compiled.textContent).toContain('1h 30m total');
    });

    it('shows an archived badge for recently archived templates but keeps them visible', async () => {
      const templates = [
        template({ id: 'template-1', name: 'Active Template', isArchived: false }),
        template({
          id: 'template-2',
          name: 'Old Template',
          isArchived: true,
          archivedAt: daysAgo(5),
        }),
      ];
      const { fixture } = await setup({ initialTemplates: templates });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Active Template');
      expect(compiled.textContent).toContain('Old Template');
      expect(compiled.textContent).toContain('Archived');
    });

    it('hides the archive button for an already-archived template', async () => {
      const { fixture } = await setup({ initialTemplates: [template({ isArchived: true })] });
      await settle(fixture);

      expect(findButtonByText(fixture.nativeElement as HTMLElement, 'Archive')).toBeUndefined();
    });
  });

  describe('hiding long-archived templates', () => {
    it('hides templates archived 30 days or more, and shows 29-day-old ones', async () => {
      const { fixture } = await setup({
        initialTemplates: [
          template({ id: 't1', name: 'Fresh', isArchived: true, archivedAt: daysAgo(29) }),
          template({ id: 't2', name: 'Stale', isArchived: true, archivedAt: daysAgo(31) }),
        ],
      });
      await settle(fixture);

      const text = (fixture.nativeElement as HTMLElement).textContent;
      expect(text).toContain('Fresh');
      expect(text).not.toContain('Stale');
      expect(text).toContain('1 archived hidden');
    });

    it('reveals hidden templates when Show archived is switched on', async () => {
      const { fixture } = await setup({
        initialTemplates: [
          template({ id: 't1', name: 'Active' }),
          template({ id: 't2', name: 'Stale', isArchived: true, archivedAt: daysAgo(40) }),
        ],
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      const toggle = archivedToggle(compiled)!;
      expect(toggle.getAttribute('aria-checked')).toBe('false');
      toggle.click();
      await settle(fixture);

      expect(compiled.textContent).toContain('Stale');
      expect(archivedToggle(compiled)!.getAttribute('aria-checked')).toBe('true');
      expect(compiled.textContent).not.toContain('archived hidden');
    });

    it('has no toggle when nothing is hidden', async () => {
      const { fixture } = await setup({
        initialTemplates: [
          template({ id: 't1', isArchived: true, archivedAt: daysAgo(2) }),
          template({ id: 't2', name: 'Other' }),
        ],
      });
      await settle(fixture);

      expect(archivedToggle(fixture.nativeElement as HTMLElement)).toBeNull();
    });

    it('shows the all-hidden state when every template is long archived', async () => {
      const { fixture } = await setup({
        initialTemplates: [template({ isArchived: true, archivedAt: daysAgo(60) })],
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      expect(compiled.textContent).toContain('All task templates are archived and hidden');
      expect(compiled.textContent).not.toContain('No task templates yet');
      expect(archivedToggle(compiled)).not.toBeNull();
    });

    it('keeps a just-archived template listed', async () => {
      const { fixture } = await setup({ initialTemplates: [template({ name: 'Just now' })] });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, 'Archive')!.click();
      await settle(fixture);

      expect(compiled.textContent).toContain('Just now');
      expect(compiled.textContent).toContain('Archived');
      expect(archivedToggle(compiled)).toBeNull();
    });
  });

  describe('isArchivedExpired', () => {
    const now = new Date('2026-11-23T12:00:00Z');
    const at = (iso: string | null, isArchived = true) =>
      isArchivedExpired(template({ isArchived, archivedAt: iso }), now);

    it('is inclusive at exactly 30 days', () => {
      expect(at('2026-10-24T12:00:00Z')).toBe(true);
      expect(at('2026-10-24T12:00:01Z')).toBe(false);
    });

    it('never expires null, future, unparsable or non-archived values', () => {
      expect(at(null)).toBe(false);
      expect(at('2027-01-01T00:00:00Z')).toBe(false);
      expect(at('not a date')).toBe(false);
      expect(at('2020-01-01T00:00:00Z', false)).toBe(false);
    });
  });

  describe('creating a template', () => {
    it('disables the submit button until a name is entered', async () => {
      const { fixture } = await setup();
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      const submit = findButtonByText(compiled, 'Add template')!;
      expect(submit.disabled).toBe(true);

      setInputValue(templateNameInput(compiled), 'Bedtime routine');
      fixture.detectChanges();

      expect(submit.disabled).toBe(false);
    });

    it('submits trimmed field values and expands the newly created template', async () => {
      const { fixture, taskLibrary } = await setup();
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      setInputValue(templateNameInput(compiled), '  Bedtime routine  ');
      setInputValue(templateIconInput(compiled), ' 🌙 ');
      fixture.detectChanges();
      compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(taskLibrary.createTaskTemplate).toHaveBeenCalledWith(
        'child-1',
        expect.objectContaining({ name: 'Bedtime routine', icon: '🌙' }),
      );
      expect(compiled.textContent).toContain('Bedtime routine');
      // Expanded automatically -- the subtasks panel (with its own add-subtask form) is visible.
      expect(compiled.textContent).toContain('Subtasks');
    });

    it('submits the color picked from the swatch list', async () => {
      const { fixture, taskLibrary } = await setup();
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      setInputValue(templateNameInput(compiled), 'Bedtime routine');
      setInputValue(templateIconInput(compiled), '🌙');
      compiled
        .querySelector<HTMLButtonElement>(
          'app-color-swatch-picker [role="radio"][aria-label="#0ea5e9"]',
        )!
        .click();
      fixture.detectChanges();
      compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(taskLibrary.createTaskTemplate).toHaveBeenCalledWith(
        'child-1',
        expect.objectContaining({ color: '#0ea5e9' }),
      );
    });

    it('resets the form after a successful create', async () => {
      const { fixture } = await setup();
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      setInputValue(templateNameInput(compiled), 'Bedtime routine');
      fixture.detectChanges();
      compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(templateNameInput(compiled).value).toBe('');
    });

    it('shows a translated error and keeps the entered name when creation fails', async () => {
      const { fixture } = await setup({
        taskLibrary: { createTaskTemplate: vi.fn(async () => Promise.reject(new Error('boom'))) },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      setInputValue(templateNameInput(compiled), 'Bedtime routine');
      fixture.detectChanges();
      compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(compiled.textContent).toContain('Unable to create the task template.');
      expect(templateNameInput(compiled).value).toBe('Bedtime routine');
    });
  });

  describe('renaming a template', () => {
    it('renames the overall task template inline and saves the change', async () => {
      const { fixture, taskLibrary } = await setup({
        initialTemplates: [
          template({ id: 'template-1', name: 'Get ready', icon: '🎒', color: '#6366f1' }),
        ],
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Rename')!.click();
      fixture.detectChanges();

      const nameInput = compiled.querySelector<HTMLInputElement>('input[name="editTemplateName"]')!;
      setInputValue(nameInput, 'Morning routine');
      fixture.detectChanges();

      findButtonByText(compiled, 'Save')!.click();
      await settle(fixture);

      expect(taskLibrary.updateTaskTemplate).toHaveBeenCalledWith('template-1', {
        name: 'Morning routine',
        icon: '🎒',
        color: '#6366f1',
      });
      expect(compiled.textContent).toContain('Morning routine');
      expect(compiled.textContent).not.toContain('Get ready');
    });

    it('cancels an in-progress rename without saving', async () => {
      const { fixture, taskLibrary } = await setup({
        initialTemplates: [template({ id: 'template-1', name: 'Get ready' })],
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Rename')!.click();
      fixture.detectChanges();
      setInputValue(
        compiled.querySelector<HTMLInputElement>('input[name="editTemplateName"]')!,
        'Something else',
      );
      fixture.detectChanges();

      findButtonByText(compiled, 'Cancel')!.click();
      fixture.detectChanges();

      expect(taskLibrary.updateTaskTemplate).not.toHaveBeenCalled();
      expect(compiled.textContent).toContain('Get ready');
    });

    it('shows a translated error and keeps the edit form open when renaming fails', async () => {
      const { fixture } = await setup({
        initialTemplates: [template({ id: 'template-1', name: 'Get ready' })],
        taskLibrary: { updateTaskTemplate: vi.fn(async () => Promise.reject(new Error('boom'))) },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Rename')!.click();
      fixture.detectChanges();
      setInputValue(
        compiled.querySelector<HTMLInputElement>('input[name="editTemplateName"]')!,
        'Morning routine',
      );
      fixture.detectChanges();
      findButtonByText(compiled, 'Save')!.click();
      await settle(fixture);

      expect(compiled.textContent).toContain('Unable to update this task template.');
      expect(
        compiled.querySelector<HTMLInputElement>('input[name="editTemplateName"]'),
      ).not.toBeNull();
    });

    it('hides the rename button for an already-archived template', async () => {
      const { fixture } = await setup({ initialTemplates: [template({ isArchived: true })] });
      await settle(fixture);

      expect(findButtonByText(fixture.nativeElement as HTMLElement, 'Rename')).toBeUndefined();
    });
  });

  describe('archiving a template', () => {
    it('archives the clicked template and marks it archived without removing it', async () => {
      const { fixture, taskLibrary } = await setup({
        initialTemplates: [template({ id: 'template-1', name: 'Get ready' })],
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Archive')!.click();
      await settle(fixture);

      expect(taskLibrary.archiveTaskTemplate).toHaveBeenCalledWith('template-1');
      expect(compiled.textContent).toContain('Get ready');
      expect(compiled.textContent).toContain('Archived');
    });

    it('shows a translated error when archiving fails', async () => {
      const { fixture } = await setup({
        initialTemplates: [template()],
        taskLibrary: { archiveTaskTemplate: vi.fn(async () => Promise.reject(new Error('boom'))) },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Archive')!.click();
      await settle(fixture);

      expect(compiled.textContent).toContain('Unable to archive this task template.');
    });
  });

  describe('subtasks', () => {
    async function setupExpanded(
      templates: TaskTemplate[] = [template({ subtasks: [subtask()] })],
    ) {
      const result = await setup({ initialTemplates: templates });
      await settle(result.fixture);

      const compiled = result.fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Edit subtasks')!.click();
      await settle(result.fixture);

      return result;
    }

    it('toggles the subtasks panel open and closed', async () => {
      const { fixture } = await setupExpanded();
      const compiled = fixture.nativeElement as HTMLElement;

      expect(compiled.textContent).toContain('Brush teeth');

      findButtonByText(compiled, 'Hide subtasks')!.click();
      await settle(fixture);

      expect(compiled.textContent).not.toContain('Brush teeth');
    });

    it('adds a subtask via the inline form and clears it afterwards', async () => {
      const { fixture, taskLibrary } = await setupExpanded([
        template({ id: 'template-1', subtasks: [] }),
      ]);
      const compiled = fixture.nativeElement as HTMLElement;

      setInputValue(subtaskTitleInput(compiled), 'Pack lunch');
      setInputValue(subtaskDurationInput(compiled), '10');
      fixture.detectChanges();

      findButtonByText(compiled, 'Add subtask')!.click();
      await settle(fixture);

      expect(taskLibrary.addSubtask).toHaveBeenCalledWith(
        'template-1',
        'Pack lunch',
        null,
        10,
        null,
        [],
      );
      expect(compiled.textContent).toContain('Pack lunch');
      expect(subtaskTitleInput(compiled).value).toBe('');
    });

    it('disables the add-subtask button until a title is entered', async () => {
      const { fixture } = await setupExpanded([template({ id: 'template-1', subtasks: [] })]);
      const compiled = fixture.nativeElement as HTMLElement;

      expect(findButtonByText(compiled, 'Add subtask')!.disabled).toBe(true);

      setInputValue(subtaskTitleInput(compiled), 'Pack lunch');
      fixture.detectChanges();

      expect(findButtonByText(compiled, 'Add subtask')!.disabled).toBe(false);
    });

    it('shows a translated error when adding a subtask fails', async () => {
      const { fixture, taskLibrary } = await setupExpanded([
        template({ id: 'template-1', subtasks: [] }),
      ]);
      (taskLibrary.addSubtask as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('boom'));
      const compiled = fixture.nativeElement as HTMLElement;

      setInputValue(subtaskTitleInput(compiled), 'Pack lunch');
      fixture.detectChanges();
      findButtonByText(compiled, 'Add subtask')!.click();
      await settle(fixture);

      expect(compiled.textContent).toContain('Unable to add this subtask.');
    });

    it('edits a subtask inline and saves the change', async () => {
      const { fixture, taskLibrary } = await setupExpanded();
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, 'Edit')!.click();
      fixture.detectChanges();

      const titleInput = compiled.querySelector<HTMLInputElement>(
        'input[name="editSubtaskTitle-subtask-1"]',
      )!;
      setInputValue(titleInput, 'Brush teeth well');
      fixture.detectChanges();

      findButtonByText(compiled, 'Save')!.click();
      await settle(fixture);

      expect(taskLibrary.updateSubtask).toHaveBeenCalledWith(
        'template-1',
        'subtask-1',
        'Brush teeth well',
        '🪥',
        5,
        [],
      );
      expect(compiled.textContent).toContain('Brush teeth well');
    });

    it('cancels an in-progress subtask edit without saving', async () => {
      const { fixture, taskLibrary } = await setupExpanded();
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, 'Edit')!.click();
      fixture.detectChanges();
      findButtonByText(compiled, 'Cancel')!.click();
      fixture.detectChanges();

      expect(taskLibrary.updateSubtask).not.toHaveBeenCalled();
      expect(compiled.textContent).toContain('Brush teeth');
    });

    it('removes a subtask', async () => {
      const { fixture, taskLibrary } = await setupExpanded();
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, 'Remove')!.click();
      await settle(fixture);

      expect(taskLibrary.removeSubtask).toHaveBeenCalledWith('template-1', 'subtask-1');
      expect(compiled.textContent).not.toContain('Brush teeth');
    });

    it('moves a subtask down and up via the reorder buttons, submitting the full recomputed order', async () => {
      const templates = [
        template({
          id: 'template-1',
          subtasks: [
            subtask({ id: 'subtask-1', title: 'First' }),
            subtask({ id: 'subtask-2', title: 'Second' }),
          ],
        }),
      ];
      const { fixture, taskLibrary } = await setupExpanded(templates);
      const compiled = fixture.nativeElement as HTMLElement;

      const moveDownButtons = () =>
        Array.from(
          compiled.querySelectorAll('button[aria-label="Move down"]'),
        ) as HTMLButtonElement[];
      moveDownButtons()[0].click();
      await settle(fixture);

      expect(taskLibrary.reorderSubtasks).toHaveBeenCalledWith('template-1', [
        'subtask-2',
        'subtask-1',
      ]);
    });

    it('disables the up-arrow for the first subtask and the down-arrow for the last', async () => {
      const templates = [
        template({
          id: 'template-1',
          subtasks: [
            subtask({ id: 'subtask-1', title: 'First' }),
            subtask({ id: 'subtask-2', title: 'Second' }),
          ],
        }),
      ];
      const { fixture } = await setupExpanded(templates);
      const compiled = fixture.nativeElement as HTMLElement;

      const upButtons = Array.from(
        compiled.querySelectorAll('button[aria-label="Move up"]'),
      ) as HTMLButtonElement[];
      const downButtons = Array.from(
        compiled.querySelectorAll('button[aria-label="Move down"]'),
      ) as HTMLButtonElement[];

      expect(upButtons[0].disabled).toBe(true);
      expect(downButtons[0].disabled).toBe(false);
      expect(upButtons[1].disabled).toBe(false);
      expect(downButtons[1].disabled).toBe(true);
    });
  });

  describe('packing lists', () => {
    async function setupChecklist(options: SetupOptions = {}) {
      const result = await setup({ initialTemplates: [checklist()], ...options });
      await settle(result.fixture);
      const compiled = result.fixture.nativeElement as HTMLElement;
      return { ...result, compiled };
    }

    async function expand(result: Awaited<ReturnType<typeof setupChecklist>>) {
      findButtonByText(result.compiled, 'Edit subtasks')!.click();
      await settle(result.fixture);
    }

    it('creates a packing list with the evening view on from 17:00', async () => {
      const { fixture, taskLibrary } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, 'Packing list')!.click();
      setInputValue(templateNameInput(compiled), 'School bag');
      fixture.detectChanges();
      compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(taskLibrary.createTaskTemplate).toHaveBeenCalledWith('child-1', {
        name: 'School bag',
        icon: '📋',
        color: '#6366f1',
        kind: 'Checklist',
        eveningBeforeFrom: '17:00',
      });
    });

    it('creates a routine by default, with no evening view', async () => {
      const { fixture, taskLibrary } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      setInputValue(templateNameInput(compiled), 'Bedtime');
      fixture.detectChanges();
      compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(taskLibrary.createTaskTemplate).toHaveBeenCalledWith(
        'child-1',
        expect.objectContaining({ kind: 'Routine', eveningBeforeFrom: null }),
      );
    });

    it('shows a packing list with its item count instead of a duration', async () => {
      const { compiled } = await setupChecklist();

      expect(compiled.textContent).toContain('Packing list');
      expect(compiled.textContent).toContain('(2 items)');
      expect(compiled.textContent).not.toContain('total');
    });

    it('shows each item’s days and no duration input', async () => {
      const result = await setupChecklist();
      await expand(result);

      const text = result.compiled.textContent ?? '';
      expect(text).toContain('Items');
      expect(text).toContain('Every day');
      expect(text).toContain('Tue');
      expect(text).toContain('Thu');
      expect(result.compiled.querySelector('app-stepper')).toBeNull();
    });

    it('adds an item with no duration on the chosen days', async () => {
      const result = await setupChecklist();
      await expand(result);
      const { compiled, fixture, taskLibrary } = result;

      setInputValue(subtaskTitleInput(compiled), 'Swimming kit');
      compiled
        .querySelector<HTMLButtonElement>('form app-weekday-picker button[aria-label="Thursday"]')!
        .click();
      await settle(fixture);
      findButtonByText(compiled, 'Add item')!.click();
      await settle(fixture);

      expect(taskLibrary.addSubtask).toHaveBeenCalledWith('bag-1', 'Swimming kit', null, 0, null, [
        'Thursday',
      ]);
    });

    it('edits an item’s days', async () => {
      const result = await setupChecklist();
      await expand(result);
      const { compiled, fixture, taskLibrary } = result;

      lastButton(compiled, 'Edit').click();
      await settle(fixture);
      compiled
        .querySelector<HTMLButtonElement>('li app-weekday-picker button[aria-label="Tuesday"]')!
        .click();
      await settle(fixture);
      findButtonByText(compiled, 'Save')!.click();
      await settle(fixture);

      expect(taskLibrary.updateSubtask).toHaveBeenCalledWith(
        'bag-1',
        'item-2',
        'Gym clothes',
        null,
        0,
        ['Thursday'],
      );
    });

    it('turns the evening view off and on', async () => {
      const result = await setupChecklist();
      await expand(result);
      const { compiled, fixture, taskLibrary } = result;

      const toggle = () =>
        compiled.querySelector<HTMLButtonElement>(
          'button[role="switch"][aria-label="Show the evening before from"]',
        )!;
      expect(toggle().getAttribute('aria-checked')).toBe('true');

      toggle().click();
      await settle(fixture);
      expect(taskLibrary.setChecklistOptions).toHaveBeenCalledWith('bag-1', null);
      expect(compiled.textContent).toContain('Off: the list shows on the day only.');

      toggle().click();
      await settle(fixture);
      expect(taskLibrary.setChecklistOptions).toHaveBeenLastCalledWith('bag-1', '17:00');
    });

    it('shows the child’s pending suggestions above the items', async () => {
      const result = await setupChecklist({
        initialTemplates: [
          checklist({
            suggestions: [
              {
                id: 'suggestion-1',
                title: 'Recorder',
                weekdays: ['Friday'],
                suggestedBy: 'child-1',
                status: 'Pending',
                suggestedAt: '2026-10-12T15:00:00Z',
                resolvedAt: null,
                subtaskId: null,
              },
            ],
          }),
        ],
      });
      await expand(result);

      expect(result.compiled.textContent).toContain('Suggested by Sam');
      expect(result.compiled.textContent).toContain('Recorder');
    });

    it('offers no copy action when the guardian has one child', async () => {
      const { compiled } = await setupChecklist();

      expect(findButtonByText(compiled, 'Copy to…')).toBeUndefined();
    });

    it('copies a template to another child and says so', async () => {
      const { compiled, fixture, taskLibrary } = await setupChecklist({
        guardians: { listMyChildren: vi.fn(async () => twoChildren) },
      });

      findButtonByText(compiled, 'Copy to…')!.click();
      await settle(fixture);
      const select = compiled.querySelector<HTMLSelectElement>('select[id="copyTarget-bag-1"]')!;
      expect(Array.from(select.options).map((option) => option.textContent?.trim())).toEqual([
        'Ida',
      ]);

      lastButton(compiled, 'Copy to…').click();
      await settle(fixture);

      expect(taskLibrary.copyTaskTemplate).toHaveBeenCalledWith('bag-1', 'child-2');
      expect(compiled.textContent).toContain('Copied to Ida.');
      expect(compiled.querySelector('select[id="copyTarget-bag-1"]')).toBeNull();
    });

    it('shows an error when copying fails', async () => {
      const { compiled, fixture } = await setupChecklist({
        guardians: { listMyChildren: vi.fn(async () => twoChildren) },
        taskLibrary: { copyTaskTemplate: vi.fn().mockRejectedValue(new Error('403')) },
      });

      findButtonByText(compiled, 'Copy to…')!.click();
      await settle(fixture);
      lastButton(compiled, 'Copy to…').click();
      await settle(fixture);

      expect(compiled.textContent).toContain('Unable to copy this task template.');
    });

    it('opens the list with a waiting suggestion when arriving with ?child=', async () => {
      const pending = {
        id: 'suggestion-1',
        title: 'Recorder',
        weekdays: [],
        suggestedBy: 'child-1',
        status: 'Pending' as const,
        suggestedAt: '2026-10-12T15:00:00Z',
        resolvedAt: null,
        subtaskId: null,
      };
      const { compiled } = await setupChecklist({
        requestedChildId: 'child-1',
        initialTemplates: [
          template({ id: 'routine-1', name: 'Bedtime' }),
          checklist({ suggestions: [pending] }),
        ],
      });

      expect(compiled.textContent).toContain('Suggested by Sam');
      expect(compiled.textContent).toContain('Hide subtasks');
    });

    it('opens nothing without ?child=', async () => {
      const { compiled } = await setupChecklist();

      expect(compiled.textContent).not.toContain('Hide subtasks');
    });

    it('preselects the child named in ?child=', async () => {
      const { taskLibrary } = await setupChecklist({
        requestedChildId: 'child-2',
        guardians: { listMyChildren: vi.fn(async () => twoChildren) },
      });

      expect(taskLibrary.listTaskTemplates).toHaveBeenCalledWith('child-2');
    });
  });

  describe('duration display', () => {
    it('formats subtask durations as minutes, whole hours, or hours and minutes', async () => {
      const { fixture } = await setup({
        initialTemplates: [
          template({
            totalDurationMinutes: 185,
            subtasks: [
              subtask({ id: 's-35', title: 'Short', durationMinutes: 35 }),
              subtask({ id: 's-60', title: 'Hour', durationMinutes: 60 }),
              subtask({ id: 's-90', title: 'Long', durationMinutes: 90 }),
            ],
          }),
        ],
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Edit subtasks')!.click();
      await settle(fixture);

      const durations = Array.from(compiled.querySelectorAll('span.text-slate-400'))
        .map((span) => span.textContent?.trim() ?? '')
        .filter((text) => text.startsWith('·'));
      expect(durations).toEqual(['· 35m', '· 1h', '· 1h 30m']);
      expect(compiled.textContent).toContain('(3h 5m total)');
    });
  });

  describe('selected child name', () => {
    it('names the selected child, not the first, on a pending suggestion', async () => {
      const { fixture } = await setup({
        requestedChildId: 'child-2',
        guardians: { listMyChildren: vi.fn(async () => twoChildren) },
        initialTemplates: [checklist({ suggestions: [suggestion()] })],
      });
      await settle(fixture);

      const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
      expect(text).toContain('Suggested by Ida');
      expect(text).not.toContain('Suggested by Emil');
    });
  });

  describe('kind options', () => {
    it('offers a routine and a packing list, with the routine selected', async () => {
      const { fixture } = await setup();
      await settle(fixture);

      const options = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
          '[role="radiogroup"][aria-label="Kind of template"] [role="radio"]',
        ),
      );
      expect(options.map((option) => option.textContent?.trim())).toEqual([
        'Routine',
        'Packing list',
      ]);
      expect(options.map((option) => option.getAttribute('aria-checked'))).toEqual([
        'true',
        'false',
      ]);
    });
  });

  describe('initial values', () => {
    it('opens the add-subtask form of a freshly created template empty', async () => {
      const { fixture } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      setInputValue(templateNameInput(compiled), 'Bedtime');
      fixture.detectChanges();
      compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(subtaskTitleInput(compiled).value).toBe('');
      expect(compiled.querySelector<HTMLInputElement>('input[name="newSubtaskIcon"]')!.value).toBe(
        '',
      );
    });
  });

  describe('switching child', () => {
    async function setupTwoChildren(initialTemplates: TaskTemplate[]) {
      // The same template id for both children: a stale id would still match after the switch.
      const result = await setup({
        guardians: { listMyChildren: vi.fn(async () => twoChildren) },
        initialTemplates,
      });
      await settle(result.fixture);
      return { ...result, compiled: result.fixture.nativeElement as HTMLElement };
    }

    it('collapses the template that was expanded for the previous child', async () => {
      const { fixture, compiled } = await setupTwoChildren([template({ subtasks: [subtask()] })]);
      findButtonByText(compiled, 'Edit subtasks')!.click();
      await settle(fixture);
      expect(compiled.textContent).toContain('Brush teeth');

      await switchChild(fixture, 'child-2');

      expect(compiled.textContent).not.toContain('Brush teeth');
      expect(findButtonByText(compiled, 'Hide subtasks')).toBeUndefined();
      expect(findButtonByText(compiled, 'Edit subtasks')).toBeDefined();
    });

    it('closes an open copy picker', async () => {
      const { fixture, compiled } = await setupTwoChildren([template({ id: 'bag-1' })]);
      findButtonByText(compiled, 'Copy to…')!.click();
      await settle(fixture);
      expect(compiled.querySelector('select[id="copyTarget-bag-1"]')).not.toBeNull();

      await switchChild(fixture, 'child-2');

      expect(compiled.querySelector('select[id="copyTarget-bag-1"]')).toBeNull();
    });

    it('forgets the last copy, also when switching back', async () => {
      const { fixture, compiled } = await setupTwoChildren([template({ id: 'bag-1' })]);
      findButtonByText(compiled, 'Copy to…')!.click();
      await settle(fixture);
      lastButton(compiled, 'Copy to…').click();
      await settle(fixture);
      expect(compiled.querySelector('[role="status"]')?.textContent).toContain('Copied to Ida.');

      await switchChild(fixture, 'child-2');
      expect(compiled.querySelector('[role="status"]')).toBeNull();

      await switchChild(fixture, 'child-1');
      expect(compiled.querySelector('[role="status"]')).toBeNull();
    });
  });

  describe('suggestion auto-expansion', () => {
    it('does not open a list whose suggestions are all resolved', async () => {
      const { fixture } = await setup({
        requestedChildId: 'child-1',
        guardians: { listMyChildren: vi.fn(async () => twoChildren) },
        initialTemplates: [
          checklist({
            id: 'bag-resolved',
            name: 'Resolved bag',
            subtasks: [subtask({ id: 'a', title: 'Alpha item', durationMinutes: 0 })],
            suggestions: [
              suggestion({ id: 'approved', status: 'Approved' }),
              suggestion({ id: 'declined', status: 'Declined' }),
            ],
          }),
          checklist({
            id: 'bag-waiting',
            name: 'Waiting bag',
            subtasks: [subtask({ id: 'b', title: 'Beta item', durationMinutes: 0 })],
            suggestions: [suggestion({ id: 'waiting', status: 'Pending' })],
          }),
        ],
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Beta item');
      expect(compiled.textContent).not.toContain('Alpha item');
    });

    it('opens the waiting list once, not again when the child is reloaded', async () => {
      const { fixture, taskLibrary } = await setup({
        requestedChildId: 'child-1',
        guardians: { listMyChildren: vi.fn(async () => twoChildren) },
        initialTemplates: [checklist({ suggestions: [suggestion()] })],
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Hide subtasks');

      findButtonByText(compiled, 'Hide subtasks')!.click();
      await settle(fixture);
      await switchChild(fixture, 'child-2');
      await switchChild(fixture, 'child-1');

      expect(
        vi.mocked(taskLibrary.listTaskTemplates!).mock.calls.filter(([id]) => id === 'child-1'),
      ).toHaveLength(2);
      expect(findButtonByText(compiled, 'Hide subtasks')).toBeUndefined();
    });
  });

  describe('template editing', () => {
    function swatch(compiled: HTMLElement, color: string): HTMLElement {
      return compiled.querySelector<HTMLElement>(
        `app-color-swatch-picker [role="radio"][aria-label="${color}"]`,
      )!;
    }

    function editNameInput(compiled: HTMLElement): HTMLInputElement | null {
      return compiled.querySelector<HTMLInputElement>('input[name="editTemplateName"]');
    }

    function editIconInput(compiled: HTMLElement): HTMLInputElement {
      return compiled.querySelector<HTMLInputElement>('input[name="editTemplateIcon"]')!;
    }

    function submitEditForm(compiled: HTMLElement): void {
      editNameInput(compiled)!.closest('form')!.dispatchEvent(new Event('submit'));
    }

    async function startEditing(fixture: ComponentFixture<ManageTasks>): Promise<HTMLElement> {
      const compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Rename')!.click();
      await settle(fixture);
      return compiled;
    }

    it('drops the edit form of one template when another template is toggled', async () => {
      const { fixture } = await setup({
        initialTemplates: [
          template({ id: 'template-a', name: 'Alpha routine' }),
          template({ id: 'template-b', name: 'Beta routine' }),
        ],
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Rename')!.click();
      await settle(fixture);
      expect(editNameInput(compiled)).not.toBeNull();

      const betaToggle = Array.from(compiled.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Beta routine'),
      )!;
      betaToggle.click();
      await settle(fixture);

      expect(editNameInput(compiled)).toBeNull();
      expect(compiled.textContent).toContain('Alpha routine');
    });

    it('opens the edit form with the template name, icon and a non-default colour', async () => {
      const { fixture } = await setup({
        initialTemplates: [template({ name: 'Get ready', icon: '🎒', color: '#0ea5e9' })],
      });
      await settle(fixture);

      const compiled = await startEditing(fixture);

      expect(editNameInput(compiled)!.value).toBe('Get ready');
      expect(editIconInput(compiled).value).toBe('🎒');
      expect(swatch(compiled, '#0ea5e9').getAttribute('aria-checked')).toBe('true');
      expect(swatch(compiled, '#6366f1').getAttribute('aria-checked')).toBe('false');
    });

    it('clears a failed-save error when the edit is cancelled and started again', async () => {
      const { fixture } = await setup({
        initialTemplates: [template({ name: 'Get ready' })],
        taskLibrary: { updateTaskTemplate: vi.fn(async () => Promise.reject(new Error('boom'))) },
      });
      await settle(fixture);
      const compiled = await startEditing(fixture);
      submitEditForm(compiled);
      await settle(fixture);
      expect(compiled.textContent).toContain('Unable to update this task template.');

      findButtonByText(compiled, 'Cancel')!.click();
      await settle(fixture);
      findButtonByText(compiled, 'Rename')!.click();
      await settle(fixture);

      expect(editNameInput(compiled)).not.toBeNull();
      expect(compiled.textContent).not.toContain('Unable to update this task template.');
    });

    it('saves the trimmed name, icon and colour', async () => {
      const { fixture, taskLibrary } = await setup({
        initialTemplates: [template({ id: 'template-1' })],
      });
      await settle(fixture);
      const compiled = await startEditing(fixture);

      setInputValue(editNameInput(compiled)!, '  Morning routine  ');
      setInputValue(editIconInput(compiled), ' 🌙 ');
      internals(fixture).editTemplateColor.set(' #0ea5e9 ');
      fixture.detectChanges();
      submitEditForm(compiled);
      await settle(fixture);

      expect(taskLibrary.updateTaskTemplate).toHaveBeenCalledExactlyOnceWith('template-1', {
        name: 'Morning routine',
        icon: '🌙',
        color: '#0ea5e9',
      });
    });

    it('does not save a blank name', async () => {
      const { fixture, taskLibrary } = await setup({ initialTemplates: [template()] });
      await settle(fixture);
      const compiled = await startEditing(fixture);

      setInputValue(editNameInput(compiled)!, '   ');
      fixture.detectChanges();
      submitEditForm(compiled);
      await settle(fixture);

      expect(taskLibrary.updateTaskTemplate).not.toHaveBeenCalled();
      expect(editNameInput(compiled)).not.toBeNull();
    });

    it('does not save a blank icon', async () => {
      const { fixture, taskLibrary } = await setup({ initialTemplates: [template()] });
      await settle(fixture);
      const compiled = await startEditing(fixture);

      setInputValue(editIconInput(compiled), '   ');
      fixture.detectChanges();
      submitEditForm(compiled);
      await settle(fixture);

      expect(taskLibrary.updateTaskTemplate).not.toHaveBeenCalled();
      expect(editNameInput(compiled)).not.toBeNull();
    });
  });

  describe('creating a template: colour and reset', () => {
    it('submits the trimmed colour', async () => {
      const { fixture, taskLibrary } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      setInputValue(templateNameInput(compiled), 'Bedtime');
      internals(fixture).newTemplateColor.set(' #0ea5e9 ');
      fixture.detectChanges();
      compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(taskLibrary.createTaskTemplate).toHaveBeenCalledWith(
        'child-1',
        expect.objectContaining({ color: '#0ea5e9' }),
      );
    });

    it('resets the icon and colour to their defaults after a create', async () => {
      const { fixture } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;
      expect(templateIconInput(compiled).value).toBe('📋');

      setInputValue(templateNameInput(compiled), 'Bedtime');
      setInputValue(templateIconInput(compiled), '🌙');
      compiled
        .querySelector<HTMLButtonElement>(
          'app-color-swatch-picker [role="radio"][aria-label="#0ea5e9"]',
        )!
        .click();
      fixture.detectChanges();
      compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(templateIconInput(compiled).value).toBe('📋');
      expect(internals(fixture).newTemplateColor()).toBe('#6366f1');
      expect(
        compiled
          .querySelector('app-color-swatch-picker [role="radio"][aria-label="#6366f1"]')!
          .getAttribute('aria-checked'),
      ).toBe('true');
    });
  });

  describe('subtasks (hardening)', () => {
    async function setupExpanded(
      templates: TaskTemplate[] = [template({ subtasks: [subtask()] })],
      taskLibrary: Partial<TaskLibraryService> = {},
    ) {
      const result = await setup({ initialTemplates: templates, taskLibrary });
      await settle(result.fixture);
      const compiled = result.fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Edit subtasks')!.click();
      await settle(result.fixture);
      return { ...result, compiled };
    }

    function addForm(compiled: HTMLElement): HTMLFormElement {
      return subtaskTitleInput(compiled).closest('form')!;
    }

    function subtaskIconInput(compiled: HTMLElement): HTMLInputElement {
      return compiled.querySelector('input[name="newSubtaskIcon"]')!;
    }

    function editTitleInput(compiled: HTMLElement, id: string): HTMLInputElement | null {
      return compiled.querySelector(`input[name="editSubtaskTitle-${id}"]`);
    }

    function editIconInput(compiled: HTMLElement, id: string): HTMLInputElement {
      return compiled.querySelector(`input[name="editSubtaskIcon-${id}"]`)!;
    }

    function buttonsByText(compiled: HTMLElement, text: string): HTMLButtonElement[] {
      return Array.from(compiled.querySelectorAll<HTMLButtonElement>('button')).filter(
        (button) => button.textContent?.trim() === text,
      );
    }

    describe('adding a subtask', () => {
      it('submits the trimmed title and icon', async () => {
        const { fixture, compiled, taskLibrary } = await setupExpanded([
          template({ id: 'template-1' }),
        ]);

        setInputValue(subtaskTitleInput(compiled), '  Floss  ');
        setInputValue(subtaskIconInput(compiled), ' 🧵 ');
        fixture.detectChanges();
        findButtonByText(compiled, 'Add subtask')!.click();
        await settle(fixture);

        expect(taskLibrary.addSubtask).toHaveBeenCalledExactlyOnceWith(
          'template-1',
          'Floss',
          '🧵',
          5,
          null,
          [],
        );
      });

      it('does not add a whitespace-only title', async () => {
        const { fixture, compiled, taskLibrary } = await setupExpanded([template()]);

        setInputValue(subtaskTitleInput(compiled), '   ');
        fixture.detectChanges();
        addForm(compiled).dispatchEvent(new Event('submit'));
        await settle(fixture);

        expect(taskLibrary.addSubtask).not.toHaveBeenCalled();
      });

      it.each([0, -1])('does not add a routine step with a duration of %i', async (duration) => {
        const tpl = template({ id: 'template-1' });
        const { fixture, compiled, taskLibrary } = await setupExpanded([tpl]);

        setInputValue(subtaskTitleInput(compiled), 'Floss');
        internals(fixture).newSubtaskDuration.set(duration);
        fixture.detectChanges();
        expect(findButtonByText(compiled, 'Add subtask')!.disabled).toBe(true);

        // The disabled button blocks a click, so reach the guard through the handler and the form.
        await internals(fixture).addSubtask(tpl);
        addForm(compiled).dispatchEvent(new Event('submit'));
        await settle(fixture);

        expect(taskLibrary.addSubtask).not.toHaveBeenCalled();
      });

      it('adds a packing-list item with a duration of 0 whatever the duration holds', async () => {
        const { fixture, compiled, taskLibrary } = await setupExpanded([checklist()]);

        internals(fixture).newSubtaskDuration.set(7);
        setInputValue(subtaskTitleInput(compiled), 'Water bottle');
        fixture.detectChanges();
        findButtonByText(compiled, 'Add item')!.click();
        await settle(fixture);

        expect(taskLibrary.addSubtask).toHaveBeenCalledExactlyOnceWith(
          'bag-1',
          'Water bottle',
          null,
          0,
          null,
          [],
        );
      });

      it('disables its own add button while the add is pending', async () => {
        const pending = deferred<TaskTemplate>();
        const { fixture, compiled } = await setupExpanded([template({ id: 'template-1' })], {
          addSubtask: vi.fn(() => pending.promise),
        });

        setInputValue(subtaskTitleInput(compiled), 'Floss');
        fixture.detectChanges();
        expect(findButtonByText(compiled, 'Add subtask')!.disabled).toBe(false);
        findButtonByText(compiled, 'Add subtask')!.click();
        await settle(fixture);

        expect(findButtonByText(compiled, 'Add subtask')!.disabled).toBe(true);

        pending.resolve(template({ id: 'template-1' }));
        await settle(fixture);
      });

      it('resets the title, icon and duration after a successful add', async () => {
        const { fixture, compiled } = await setupExpanded([template({ id: 'template-1' })]);

        setInputValue(subtaskTitleInput(compiled), 'Floss');
        setInputValue(subtaskIconInput(compiled), '🧵');
        setInputValue(subtaskDurationInput(compiled), '12');
        fixture.detectChanges();
        expect(subtaskDurationInput(compiled).value).toBe('12');
        findButtonByText(compiled, 'Add subtask')!.click();
        await settle(fixture);

        expect(subtaskTitleInput(compiled).value).toBe('');
        expect(subtaskIconInput(compiled).value).toBe('');
        expect(subtaskDurationInput(compiled).value).toBe('5');
      });
    });

    describe('editing a subtask', () => {
      async function startEdit(
        templates?: TaskTemplate[],
        taskLibrary?: Partial<TaskLibraryService>,
      ) {
        const result = await setupExpanded(templates, taskLibrary);
        findButtonByText(result.compiled, 'Edit')!.click();
        await settle(result.fixture);
        return result;
      }

      it('saves the trimmed title and icon', async () => {
        const { fixture, compiled, taskLibrary } = await startEdit();

        setInputValue(editTitleInput(compiled, 'subtask-1')!, '  Brush well  ');
        setInputValue(editIconInput(compiled, 'subtask-1'), ' 🧼 ');
        fixture.detectChanges();
        findButtonByText(compiled, 'Save')!.click();
        await settle(fixture);

        expect(taskLibrary.updateSubtask).toHaveBeenCalledExactlyOnceWith(
          'template-1',
          'subtask-1',
          'Brush well',
          '🧼',
          5,
          [],
        );
        expect(editTitleInput(compiled, 'subtask-1')).toBeNull();
      });

      it('saves a cleared icon as null', async () => {
        const { fixture, compiled, taskLibrary } = await startEdit();

        setInputValue(editIconInput(compiled, 'subtask-1'), '  ');
        fixture.detectChanges();
        findButtonByText(compiled, 'Save')!.click();
        await settle(fixture);

        expect(taskLibrary.updateSubtask).toHaveBeenCalledExactlyOnceWith(
          'template-1',
          'subtask-1',
          'Brush teeth',
          null,
          5,
          [],
        );
      });

      it('does not save a blank title', async () => {
        const tpl = template({ subtasks: [subtask()] });
        const { fixture, compiled, taskLibrary } = await startEdit([tpl]);

        setInputValue(editTitleInput(compiled, 'subtask-1')!, '   ');
        fixture.detectChanges();
        expect(findButtonByText(compiled, 'Save')!.disabled).toBe(true);
        await internals(fixture).saveSubtask(tpl, 'subtask-1');
        await settle(fixture);

        expect(taskLibrary.updateSubtask).not.toHaveBeenCalled();
        expect(editTitleInput(compiled, 'subtask-1')).not.toBeNull();
      });

      it.each([0, -1])('does not save a routine step with a duration of %i', async (duration) => {
        const { fixture, compiled, taskLibrary } = await startEdit();

        internals(fixture).editSubtaskDuration.set(duration);
        fixture.detectChanges();
        // Unlike the add button, Save is not disabled on the duration, so the click reaches the guard.
        expect(findButtonByText(compiled, 'Save')!.disabled).toBe(false);
        findButtonByText(compiled, 'Save')!.click();
        await settle(fixture);

        expect(taskLibrary.updateSubtask).not.toHaveBeenCalled();
        expect(editTitleInput(compiled, 'subtask-1')).not.toBeNull();
      });

      it('saves a packing-list item with a duration of 0 and its weekdays', async () => {
        const { fixture, compiled, taskLibrary } = await setupExpanded([checklist()]);
        buttonsByText(compiled, 'Edit')[1].click();
        await settle(fixture);

        internals(fixture).editSubtaskDuration.set(9);
        fixture.detectChanges();
        findButtonByText(compiled, 'Save')!.click();
        await settle(fixture);

        expect(taskLibrary.updateSubtask).toHaveBeenCalledExactlyOnceWith(
          'bag-1',
          'item-2',
          'Gym clothes',
          null,
          0,
          ['Tuesday', 'Thursday'],
        );
      });

      it('disables its own save button while the save is pending', async () => {
        const pending = deferred<TaskTemplate>();
        const { fixture, compiled } = await startEdit(undefined, {
          updateSubtask: vi.fn(() => pending.promise),
        });

        expect(findButtonByText(compiled, 'Save')!.disabled).toBe(false);
        findButtonByText(compiled, 'Save')!.click();
        await settle(fixture);

        expect(findButtonByText(compiled, 'Save')!.disabled).toBe(true);

        pending.resolve(template({ subtasks: [subtask()] }));
        await settle(fixture);
      });

      it('shows a translated error when saving fails and keeps the edit open', async () => {
        const { fixture, compiled } = await startEdit(undefined, {
          updateSubtask: vi.fn(async () => Promise.reject(new Error('boom'))),
        });

        findButtonByText(compiled, 'Save')!.click();
        await settle(fixture);

        expect(compiled.textContent).toContain('Unable to update this subtask.');
        expect(editTitleInput(compiled, 'subtask-1')).not.toBeNull();
      });
    });

    describe('removing a subtask', () => {
      const two = [
        template({
          subtasks: [
            subtask({ id: 'subtask-1', title: 'First' }),
            subtask({ id: 'subtask-2', title: 'Second' }),
          ],
        }),
      ];

      it('shows a translated error when removing fails', async () => {
        const { fixture, compiled } = await setupExpanded(undefined, {
          removeSubtask: vi.fn(async () => Promise.reject(new Error('boom'))),
        });

        findButtonByText(compiled, 'Remove')!.click();
        await settle(fixture);

        expect(compiled.textContent).toContain('Unable to remove this subtask.');
        expect(compiled.textContent).toContain('Brush teeth');
      });

      it('disables only the row being removed while the removal is pending', async () => {
        const pending = deferred();
        const { fixture, compiled } = await setupExpanded(two, {
          removeSubtask: vi.fn(() => pending.promise),
        });

        buttonsByText(compiled, 'Remove')[0].click();
        await settle(fixture);

        const removes = buttonsByText(compiled, 'Remove');
        expect(removes[0].disabled).toBe(true);
        expect(removes[1].disabled).toBe(false);

        pending.resolve();
        await settle(fixture);
      });
    });

    describe('collapse and re-expand', () => {
      it('clears the error, the subtask edit and the new-subtask form', async () => {
        const { fixture, compiled } = await setupExpanded(
          [
            template({
              subtasks: [
                subtask({ id: 'subtask-1', title: 'First' }),
                subtask({ id: 'subtask-2', title: 'Second' }),
              ],
            }),
          ],
          { removeSubtask: vi.fn(async () => Promise.reject(new Error('boom'))) },
        );

        // Edit the second row, then fail to remove the first: the error and the edit coexist.
        buttonsByText(compiled, 'Edit')[1].click();
        await settle(fixture);
        buttonsByText(compiled, 'Remove')[0].click();
        await settle(fixture);
        setInputValue(subtaskDurationInput(compiled), '12');
        fixture.detectChanges();
        expect(compiled.textContent).toContain('Unable to remove this subtask.');
        expect(editTitleInput(compiled, 'subtask-2')).not.toBeNull();
        expect(subtaskDurationInput(compiled).value).toBe('12');

        findButtonByText(compiled, 'Hide subtasks')!.click();
        await settle(fixture);
        findButtonByText(compiled, 'Edit subtasks')!.click();
        await settle(fixture);

        expect(compiled.textContent).not.toContain('Unable to remove this subtask.');
        expect(editTitleInput(compiled, 'subtask-2')).toBeNull();
        expect(subtaskDurationInput(compiled).value).toBe('5');
      });
    });
  });

  describe('reordering subtasks', () => {
    const three = template({
      id: 'template-1',
      subtasks: [
        subtask({ id: 'a', title: 'Alpha' }),
        subtask({ id: 'b', title: 'Bravo' }),
        subtask({ id: 'c', title: 'Charlie' }),
      ],
    });

    async function setupReorder(tpl: TaskTemplate, taskLibrary: Partial<TaskLibraryService> = {}) {
      const result = await setup({ initialTemplates: [tpl], taskLibrary });
      await settle(result.fixture);
      const compiled = result.fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Edit subtasks')!.click();
      await settle(result.fixture);
      return { ...result, compiled };
    }

    function moves(compiled: HTMLElement, label: 'Move up' | 'Move down'): HTMLButtonElement[] {
      return Array.from(
        compiled.querySelectorAll<HTMLButtonElement>(`button[aria-label="${label}"]`),
      );
    }

    it.each([-1, 1] as const)('does nothing for a single item moved by %i', async (direction) => {
      const single = template({ id: 'template-1', subtasks: [subtask({ id: 'a' })] });
      const { fixture, taskLibrary } = await setupReorder(single);

      await internals(fixture).moveSubtask(single, 0, direction);
      await settle(fixture);

      expect(taskLibrary.reorderSubtasks).not.toHaveBeenCalled();
    });

    it('does nothing for the first item up or the last item down', async () => {
      const { fixture, taskLibrary } = await setupReorder(three);

      await internals(fixture).moveSubtask(three, 0, -1);
      await internals(fixture).moveSubtask(three, 2, 1);
      await settle(fixture);

      expect(taskLibrary.reorderSubtasks).not.toHaveBeenCalled();
    });

    it('moves a middle item up, into the first place', async () => {
      const { fixture, compiled, taskLibrary } = await setupReorder(three);

      moves(compiled, 'Move up')[1].click();
      await settle(fixture);

      expect(taskLibrary.reorderSubtasks).toHaveBeenCalledExactlyOnceWith('template-1', [
        'b',
        'a',
        'c',
      ]);
    });

    it('moves a middle item down, into the last place', async () => {
      const { fixture, compiled, taskLibrary } = await setupReorder(three);

      moves(compiled, 'Move down')[1].click();
      await settle(fixture);

      expect(taskLibrary.reorderSubtasks).toHaveBeenCalledExactlyOnceWith('template-1', [
        'a',
        'c',
        'b',
      ]);
    });

    it('disables the move buttons of the template while a reorder is pending', async () => {
      const pending = deferred<TaskTemplate>();
      const { fixture, compiled } = await setupReorder(three, {
        reorderSubtasks: vi.fn(() => pending.promise),
      });

      moves(compiled, 'Move down')[0].click();
      await settle(fixture);

      expect(moves(compiled, 'Move up').every((button) => button.disabled)).toBe(true);
      expect(moves(compiled, 'Move down').every((button) => button.disabled)).toBe(true);

      pending.resolve(three);
      await settle(fixture);
    });

    it('shows a translated error when the reorder fails', async () => {
      const { fixture, compiled } = await setupReorder(three, {
        reorderSubtasks: vi.fn(async () => Promise.reject(new Error('boom'))),
      });

      moves(compiled, 'Move down')[0].click();
      await settle(fixture);

      expect(compiled.textContent).toContain('Unable to reorder subtasks.');
    });
  });

  describe('evening before', () => {
    async function setupBag(tpl: TaskTemplate, taskLibrary: Partial<TaskLibraryService> = {}) {
      const result = await setup({ initialTemplates: [tpl], taskLibrary });
      await settle(result.fixture);
      const compiled = result.fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Edit subtasks')!.click();
      await settle(result.fixture);
      return { ...result, compiled };
    }

    it.each([null, '17:00'])('does not save an unchanged value of %s', async (value) => {
      const tpl = checklist({ eveningBeforeFrom: value });
      const { fixture, taskLibrary } = await setupBag(tpl);

      await internals(fixture).setEveningBefore(tpl, value);
      await settle(fixture);

      expect(taskLibrary.setChecklistOptions).not.toHaveBeenCalled();
    });

    it('shows a translated error when saving the setting fails', async () => {
      const { fixture, compiled } = await setupBag(checklist(), {
        setChecklistOptions: vi.fn(async () => Promise.reject(new Error('boom'))),
      });

      compiled
        .querySelector<HTMLButtonElement>(
          'button[role="switch"][aria-label="Show the evening before from"]',
        )!
        .click();
      await settle(fixture);

      expect(compiled.textContent).toContain('Unable to save the packing list settings.');
    });
  });

  describe('copy picker', () => {
    async function setupCopy(
      children = threeChildren,
      taskLibrary: Partial<TaskLibraryService> = {},
    ) {
      const result = await setup({
        initialTemplates: [template({ id: 'template-1' })],
        guardians: { listMyChildren: vi.fn(async () => children) },
        taskLibrary,
      });
      await settle(result.fixture);
      const compiled = result.fixture.nativeElement as HTMLElement;
      return { ...result, compiled };
    }

    async function openPicker(result: Awaited<ReturnType<typeof setupCopy>>) {
      findButtonByText(result.compiled, 'Copy to…')!.click();
      await settle(result.fixture);
    }

    function picker(compiled: HTMLElement): HTMLSelectElement | null {
      return compiled.querySelector('select[id="copyTarget-template-1"]');
    }

    it('copies to the third child when that target is picked', async () => {
      const result = await setupCopy();
      await openPicker(result);

      const select = picker(result.compiled)!;
      select.value = 'child-3';
      select.dispatchEvent(new Event('change'));
      await settle(result.fixture);
      lastButton(result.compiled, 'Copy to…').click();
      await settle(result.fixture);

      expect(result.taskLibrary.copyTaskTemplate).toHaveBeenCalledExactlyOnceWith(
        'template-1',
        'child-3',
      );
    });

    it('copies to the first target when the select is left alone', async () => {
      const result = await setupCopy();
      await openPicker(result);

      lastButton(result.compiled, 'Copy to…').click();
      await settle(result.fixture);

      expect(result.taskLibrary.copyTaskTemplate).toHaveBeenCalledExactlyOnceWith(
        'template-1',
        'child-2',
      );
    });

    it('forgets the last copy when the picker is opened again', async () => {
      const result = await setupCopy();
      await openPicker(result);
      lastButton(result.compiled, 'Copy to…').click();
      await settle(result.fixture);
      expect(result.compiled.textContent).toContain('Copied to Ida.');

      await openPicker(result);

      expect(result.compiled.textContent).not.toContain('Copied to');
    });

    it('forgets a copy error when the picker is closed and opened again', async () => {
      const result = await setupCopy(threeChildren, {
        copyTaskTemplate: vi.fn(async () => Promise.reject(new Error('403'))),
      });
      await openPicker(result);
      lastButton(result.compiled, 'Copy to…').click();
      await settle(result.fixture);
      expect(result.compiled.textContent).toContain('Unable to copy this task template.');

      findButtonByText(result.compiled, 'Cancel')!.click();
      await settle(result.fixture);
      await openPicker(result);

      expect(result.compiled.textContent).not.toContain('Unable to copy this task template.');
    });

    it('closes the picker on Cancel', async () => {
      const result = await setupCopy();
      await openPicker(result);
      expect(picker(result.compiled)).not.toBeNull();

      findButtonByText(result.compiled, 'Cancel')!.click();
      await settle(result.fixture);

      expect(picker(result.compiled)).toBeNull();
    });

    it('leaves Copy disabled when there is no other child to copy to', async () => {
      const result = await setupCopy([twoChildren[0]]);
      const tpl = template({ id: 'template-1' });

      internals(result.fixture).openCopy(tpl);
      await settle(result.fixture);
      const copy = lastButton(result.compiled, 'Copy to…');
      expect(copy.disabled).toBe(true);
      copy.click();
      await settle(result.fixture);

      expect(result.taskLibrary.copyTaskTemplate).not.toHaveBeenCalled();
    });
  });
});

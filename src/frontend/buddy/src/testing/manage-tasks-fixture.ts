import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { vi } from 'vitest';

import { ChildSummary, GuardiansService } from '../app/core/guardians.service';
import {
  Subtask,
  TaskLibraryService,
  TaskTemplate,
  TaskTemplateDetails,
} from '../app/core/task-library.service';
import { ManageTasks } from '../app/features/guardian/task-library/manage-tasks/manage-tasks';

export function child(overrides: Partial<ChildSummary> = {}): ChildSummary {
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

export function subtask(overrides: Partial<Subtask> = {}): Subtask {
  return {
    id: 'subtask-1',
    title: 'Brush teeth',
    icon: '🪥',
    durationMinutes: 5,
    weekdays: [],
    ...overrides,
  };
}

export function template(overrides: Partial<TaskTemplate> = {}): TaskTemplate {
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

export function daysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

export function archivedToggle(compiled: HTMLElement): HTMLButtonElement | null {
  return compiled.querySelector('button[role="switch"][aria-label="Show archived"]');
}

export interface SetupOptions {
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
export async function setup(options: SetupOptions = {}) {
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

export async function settle(fixture: {
  detectChanges: () => void;
  whenStable: () => Promise<boolean>;
}) {
  fixture.detectChanges();

  for (let i = 0; i < 10; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
}

export function findButtonByText(
  compiled: HTMLElement,
  text: string,
): HTMLButtonElement | undefined {
  return Array.from(compiled.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === text,
  );
}

export function setInputValue(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

export function templateNameInput(compiled: HTMLElement): HTMLInputElement {
  return compiled.querySelector('input[name="templateName"]')!;
}

export function templateIconInput(compiled: HTMLElement): HTMLInputElement {
  return compiled.querySelector('input[name="templateIcon"]')!;
}

export function subtaskTitleInput(compiled: HTMLElement): HTMLInputElement {
  return compiled.querySelector('input[name="newSubtaskTitle"]')!;
}

export function subtaskDurationInput(compiled: HTMLElement): HTMLInputElement {
  return compiled
    .querySelector('form input[name="newSubtaskTitle"]')!
    .closest('form')!
    .querySelector('app-stepper input[type="number"]')!;
}

export function selectsOutsideForm(compiled: HTMLElement): HTMLSelectElement[] {
  return Array.from(compiled.querySelectorAll<HTMLSelectElement>('select')).filter(
    (select) => !select.closest('form'),
  );
}

export const twoChildren = [
  child({ id: 'child-1', name: { givenName: 'Emil', familyName: 'Kid' } }),
  child({ id: 'child-2', name: { givenName: 'Ida', familyName: 'Kid' } }),
];

export const threeChildren = [
  ...twoChildren,
  child({ id: 'child-3', name: { givenName: 'Noah', familyName: 'Kid' } }),
];

export function checklist(overrides: Partial<TaskTemplate> = {}): TaskTemplate {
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

export function suggestion(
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
export interface ManageTasksInternals {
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

export function internals(fixture: ComponentFixture<ManageTasks>): ManageTasksInternals {
  return fixture.componentInstance as unknown as ManageTasksInternals;
}

// A promise the test settles by hand, to hold an action in its busy state.
export function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export function lastButton(compiled: HTMLElement, text: string): HTMLButtonElement {
  const matches = Array.from(compiled.querySelectorAll<HTMLButtonElement>('button')).filter(
    (button) => button.textContent?.trim() === text,
  );
  return matches[matches.length - 1]!;
}

export async function switchChild(
  fixture: ComponentFixture<ManageTasks>,
  childId: string,
): Promise<void> {
  const select = selectsOutsideForm(fixture.nativeElement as HTMLElement)[0];
  select.value = childId;
  select.dispatchEvent(new Event('change'));
  await settle(fixture);
}

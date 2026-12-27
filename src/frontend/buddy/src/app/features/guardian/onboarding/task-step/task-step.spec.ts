import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { CalendarsService } from '../../../../core/calendars.service';
import { OnboardingSetup } from '../../../../core/onboarding.service';
import { TaskLibraryService } from '../../../../core/task-library.service';
import { addDaysIso, todayIsoDate } from '../../../../core/date-utils';
import {
  buttonByText,
  calendarDetail,
  child,
  settle,
  setupWith,
  typeInto,
  taskTemplate,
} from '../../../../../testing/onboarding-fixture';
import { TaskStep } from './task-step';

const twoSteps = [
  { id: 's1', title: 'Brush teeth', icon: null, durationMinutes: 5, weekdays: [] },
  { id: 's2', title: 'Get dressed', icon: null, durationMinutes: 10, weekdays: [] },
];

describe('TaskStep', () => {
  async function setup(
    setupState: OnboardingSetup,
    stubs: {
      taskLibrary?: Partial<TaskLibraryService>;
      calendars?: Partial<CalendarsService>;
    } = {},
  ) {
    const taskLibrary: Partial<TaskLibraryService> = {
      createTaskTemplate: vi.fn(async () => taskTemplate({ id: 'template-new' })),
      addSubtask: vi.fn(async () => taskTemplate()),
      ...stubs.taskLibrary,
    };
    const calendars: Partial<CalendarsService> = {
      scheduleTaskFromTemplate: vi.fn(async () => ({}) as never),
      ...stubs.calendars,
    };

    await TestBed.configureTestingModule({
      imports: [TaskStep],
      providers: [
        { provide: TaskLibraryService, useValue: taskLibrary },
        { provide: CalendarsService, useValue: calendars },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(TaskStep);
    fixture.componentRef.setInput('setup', setupState);
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    await settle(fixture);

    return {
      fixture,
      compiled: fixture.nativeElement as HTMLElement,
      taskLibrary,
      calendars,
      changed,
    };
  }

  const base = setupWith({ children: [child()], calendars: [calendarDetail()] });

  async function fillNewRoutine(fixture: Awaited<ReturnType<typeof setup>>['fixture']) {
    const compiled = fixture.nativeElement as HTMLElement;
    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingTaskName')!, 'Morning');
    const [first, second] = Array.from(
      compiled.querySelectorAll<HTMLInputElement>('input[aria-label^="Step "]'),
    );
    typeInto(first!, 'Brush teeth');
    typeInto(second!, 'Get dressed');
    await settle(fixture);
  }

  function saveForm(compiled: HTMLElement) {
    buttonByText(compiled, 'Save routine')!.closest('form')!.dispatchEvent(new Event('submit'));
  }

  type TaskStepFixture = Awaited<ReturnType<typeof setup>>['fixture'];

  function stepInputs(compiled: HTMLElement) {
    return Array.from(compiled.querySelectorAll<HTMLInputElement>('input[aria-label^="Step "]'));
  }

  function saveButton(compiled: HTMLElement) {
    return buttonByText(compiled, 'Save routine')!;
  }

  // The row editing methods are protected; the stepper and the remove button reach them in the app.
  function component(fixture: TaskStepFixture) {
    return fixture.componentInstance as unknown as {
      rows: { set(rows: { title: string; minutes: number }[]): void };
      canSave(): boolean;
      save(): Promise<void>;
      removeRow(index: number): void;
      updateRow(index: number, changes: { title?: string; minutes?: number }): void;
    };
  }

  async function addStep(fixture: TaskStepFixture, compiled: HTMLElement) {
    buttonByText(compiled, '+ Add step')!.click();
    await settle(fixture);
  }

  async function removeStep(fixture: TaskStepFixture, compiled: HTMLElement, index: number) {
    const buttons = Array.from(compiled.querySelectorAll<HTMLButtonElement>('button')).filter(
      (button) => button.textContent?.trim() === 'Remove step',
    );
    buttons[index]!.click();
    await settle(fixture);
  }

  async function typeSteps(fixture: TaskStepFixture, titles: string[]) {
    const inputs = stepInputs(fixture.nativeElement as HTMLElement);
    titles.forEach((title, index) => typeInto(inputs[index]!, title));
    await settle(fixture);
  }

  it('starts a child with no routines on a new one with two empty steps', async () => {
    const { compiled } = await setup(base);

    expect(compiled.querySelector<HTMLSelectElement>('#onboardingTaskTemplate')!.value).toBe('new');
    expect(compiled.querySelectorAll('input[aria-label^="Step "]').length).toBe(2);
    expect(buttonByText(compiled, 'Save routine')!.disabled).toBe(true);
    expect(stepInputs(compiled).map((input) => input.value)).toEqual(['', '']);
    expect(compiled.querySelector<HTMLInputElement>('#onboardingTaskName')!.value).toBe('');
  });

  it('adds one blank step and keeps the ones already typed', async () => {
    const { fixture, compiled } = await setup(base);
    await typeSteps(fixture, ['Brush teeth', 'Get dressed']);

    await addStep(fixture, compiled);

    expect(stepInputs(compiled).map((input) => input.value)).toEqual([
      'Brush teeth',
      'Get dressed',
      '',
    ]);
  });

  it('removes only the chosen step, first from the middle and then the last', async () => {
    const { fixture, compiled } = await setup(base);
    await addStep(fixture, compiled);
    await addStep(fixture, compiled);
    await typeSteps(fixture, ['A', 'B', 'C', 'D']);

    await removeStep(fixture, compiled, 1);
    expect(stepInputs(compiled).map((input) => input.value)).toEqual(['A', 'C', 'D']);

    await removeStep(fixture, compiled, 2);
    expect(stepInputs(compiled).map((input) => input.value)).toEqual(['A', 'C']);
  });

  it.each([
    ['blank', '', true],
    ['whitespace only', '   ', true],
    ['one character', 'M', false],
  ])('a new routine with a %s name: save disabled is %s', async (_label, name, disabled) => {
    const { fixture, compiled } = await setup(base);
    await typeSteps(fixture, ['Brush teeth', 'Get dressed']);

    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingTaskName')!, name);
    await settle(fixture);

    expect(saveButton(compiled).disabled).toBe(disabled);
  });

  it('an existing routine needs no name, only its one missing step', async () => {
    const { fixture, compiled } = await setup({
      ...base,
      templates: [{ childId: 'child-1', template: taskTemplate({ subtasks: [twoSteps[0]!] }) }],
    });

    expect(compiled.querySelector('#onboardingTaskName')).toBeNull();
    expect(stepInputs(compiled).length).toBe(1);
    expect(saveButton(compiled).disabled).toBe(true);

    await typeSteps(fixture, ['Get dressed']);

    expect(saveButton(compiled).disabled).toBe(false);
  });

  it.each([
    ['a blank title', '', 5, true],
    ['a whitespace title', '   ', 5, true],
    ['zero minutes', 'Get dressed', 0, true],
    ['one minute', 'Get dressed', 1, false],
  ])('a step with %s: save disabled is %s', async (_label, title, minutes, disabled) => {
    const { fixture, compiled } = await setup(base);
    await typeSteps(fixture, ['Brush teeth', 'x']);
    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingTaskName')!, 'Morning');

    component(fixture).updateRow(1, { title, minutes });
    await settle(fixture);

    expect(saveButton(compiled).disabled).toBe(disabled);
  });

  it('needs every step filled, not just enough of them', async () => {
    const { fixture, compiled } = await setup(base);
    await addStep(fixture, compiled);
    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingTaskName')!, 'Morning');
    await typeSteps(fixture, ['Brush teeth', 'Get dressed']);

    expect(saveButton(compiled).disabled).toBe(true);

    await typeSteps(fixture, ['Brush teeth', 'Get dressed', 'Eat breakfast']);

    expect(saveButton(compiled).disabled).toBe(false);
  });

  it('needs at least the steps the routine is missing', async () => {
    const { fixture, compiled } = await setup(base);
    await fillNewRoutine(fixture);
    expect(saveButton(compiled).disabled).toBe(false);

    component(fixture).removeRow(0);
    await settle(fixture);

    expect(stepInputs(compiled).length).toBe(1);
    expect(saveButton(compiled).disabled).toBe(true);
  });

  it('saves the template and each step in order', async () => {
    const { fixture, compiled, taskLibrary, changed } = await setup(base);

    await fillNewRoutine(fixture);
    saveForm(compiled);
    await settle(fixture);

    expect(taskLibrary.createTaskTemplate).toHaveBeenCalledWith('child-1', {
      name: 'Morning',
      icon: '📋',
      color: '#10b981',
    });
    expect(taskLibrary.addSubtask).toHaveBeenNthCalledWith(
      1,
      'template-new',
      'Brush teeth',
      null,
      5,
    );
    expect(taskLibrary.addSubtask).toHaveBeenNthCalledWith(
      2,
      'template-new',
      'Get dressed',
      null,
      5,
    );
    expect(changed).toHaveBeenCalled();
  });

  it('resumes after a failed step without creating another template', async () => {
    const addSubtask = vi
      .fn()
      .mockResolvedValueOnce(taskTemplate())
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }))
      .mockResolvedValue(taskTemplate());
    const { fixture, compiled, taskLibrary } = await setup(base, { taskLibrary: { addSubtask } });

    await fillNewRoutine(fixture);
    saveForm(compiled);
    await settle(fixture);
    expect(compiled.textContent).toContain('Unable to save the routine.');

    saveForm(compiled);
    await settle(fixture);

    expect(taskLibrary.createTaskTemplate).toHaveBeenCalledTimes(1);
    expect(addSubtask).toHaveBeenCalledTimes(3);
    expect(addSubtask).toHaveBeenLastCalledWith('template-new', 'Get dressed', null, 5);
  });

  it('completes an existing template that has too few steps', async () => {
    const { fixture, compiled, taskLibrary } = await setup({
      ...base,
      templates: [{ childId: 'child-1', template: taskTemplate({ subtasks: [twoSteps[0]!] }) }],
    });

    const rows = compiled.querySelectorAll<HTMLInputElement>('input[aria-label^="Step "]');
    expect(rows.length).toBe(1);
    typeInto(rows[0]!, 'Get dressed');
    await settle(fixture);
    saveForm(compiled);
    await settle(fixture);

    expect(taskLibrary.createTaskTemplate).not.toHaveBeenCalled();
    expect(taskLibrary.addSubtask).toHaveBeenCalledWith('template-1', 'Get dressed', null, 5);
  });

  it('schedules a ready routine once on the setup calendar for the child', async () => {
    const { fixture, compiled, calendars, changed } = await setup({
      ...base,
      templates: [{ childId: 'child-1', template: taskTemplate({ subtasks: twoSteps }) }],
    });

    buttonByText(compiled, 'Add to calendar')!.closest('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);

    expect(calendars.scheduleTaskFromTemplate).toHaveBeenCalledTimes(1);
    expect(calendars.scheduleTaskFromTemplate).toHaveBeenCalledWith('cal-1', {
      taskTemplateId: 'template-1',
      startDate: todayIsoDate(),
      startTime: '07:30:00',
      recurrence: null,
      assignedTo: 'child-1',
      title: 'Morning routine',
      icon: '🌅',
      color: '#10b981',
    });
    expect(changed).toHaveBeenCalled();
  });

  it('asks which calendar when the group has several', async () => {
    const { compiled } = await setup({
      ...base,
      calendars: [calendarDetail(), calendarDetail({ id: 'cal-2', name: 'School' })],
      templates: [{ childId: 'child-1', template: taskTemplate({ subtasks: twoSteps }) }],
    });

    expect(compiled.querySelector<HTMLSelectElement>('#onboardingTaskCalendar')!.value).toBe('');
    expect(buttonByText(compiled, 'Add to calendar')!.disabled).toBe(true);
  });

  it('asks which routine when the child has several, never guessing', async () => {
    const { compiled } = await setup({
      ...base,
      templates: [
        { childId: 'child-1', template: taskTemplate({ subtasks: twoSteps }) },
        { childId: 'child-1', template: taskTemplate({ id: 'template-2', subtasks: twoSteps }) },
      ],
    });

    expect(compiled.querySelector<HTMLSelectElement>('#onboardingTaskTemplate')!.value).toBe('');
    expect(buttonByText(compiled, 'Add to calendar')).toBeUndefined();
  });

  it('keeps the template when scheduling fails, so the retry only schedules', async () => {
    const scheduleTaskFromTemplate = vi
      .fn()
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }))
      .mockResolvedValue({});
    const { fixture, compiled, taskLibrary } = await setup(
      {
        ...base,
        templates: [{ childId: 'child-1', template: taskTemplate({ subtasks: twoSteps }) }],
      },
      { calendars: { scheduleTaskFromTemplate } },
    );
    const scheduleForm = () =>
      buttonByText(compiled, 'Add to calendar')!
        .closest('form')!
        .dispatchEvent(new Event('submit'));

    scheduleForm();
    await settle(fixture);
    expect(compiled.textContent).toContain('Unable to add the routine to the calendar.');

    scheduleForm();
    await settle(fixture);

    expect(scheduleTaskFromTemplate).toHaveBeenCalledTimes(2);
    expect(taskLibrary.createTaskTemplate).not.toHaveBeenCalled();
  });

  it('keeps the routine it just saved selected when the setup reloads with others', async () => {
    const existing = taskTemplate({ subtasks: twoSteps });
    const { fixture, compiled } = await setup({
      ...base,
      templates: [{ childId: 'child-1', template: existing }],
    });
    const choice = compiled.querySelector<HTMLSelectElement>('#onboardingTaskTemplate')!;

    typeInto(choice, 'new');
    await settle(fixture);
    await fillNewRoutine(fixture);
    saveForm(compiled);
    await settle(fixture);
    fixture.componentRef.setInput('setup', {
      ...base,
      templates: [
        { childId: 'child-1', template: existing },
        {
          childId: 'child-1',
          template: taskTemplate({ id: 'template-new', name: 'Morning', subtasks: twoSteps }),
        },
      ],
    });
    await settle(fixture);

    expect(choice.value).toBe('template-new');
    expect(buttonByText(compiled, 'Add to calendar')).toBeDefined();
  });

  it('keeps a chosen calendar when the setup reloads', async () => {
    const state = {
      ...base,
      calendars: [calendarDetail(), calendarDetail({ id: 'cal-2', name: 'School' })],
      templates: [{ childId: 'child-1', template: taskTemplate({ subtasks: twoSteps }) }],
    };
    const { fixture, compiled } = await setup(state);
    const select = compiled.querySelector<HTMLSelectElement>('#onboardingTaskCalendar')!;

    typeInto(select, 'cal-2');
    await settle(fixture);
    fixture.componentRef.setInput('setup', { ...state, hasScheduledRoutine: true });
    await settle(fixture);

    expect(select.value).toBe('cal-2');
  });

  it('only schedules within the window the guide can find the routine in again', async () => {
    const { fixture, compiled, calendars } = await setup({
      ...base,
      templates: [{ childId: 'child-1', template: taskTemplate({ subtasks: twoSteps }) }],
    });

    const component = fixture.componentInstance as unknown as { date: { set(v: string): void } };
    component.date.set(addDaysIso(todayIsoDate(), 181));
    await settle(fixture);

    expect(compiled.textContent).toContain('Pick a date between today and six months ahead.');
    expect(buttonByText(compiled, 'Add to calendar')!.disabled).toBe(true);
    expect(calendars.scheduleTaskFromTemplate).not.toHaveBeenCalled();
  });

  it('locks the steps a failed attempt already saved', async () => {
    const addSubtask = vi
      .fn()
      .mockResolvedValueOnce(taskTemplate())
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }));
    const { fixture, compiled } = await setup(base, { taskLibrary: { addSubtask } });

    await fillNewRoutine(fixture);
    saveForm(compiled);
    await settle(fixture);

    const [first, second] = Array.from(
      compiled.querySelectorAll<HTMLInputElement>('input[aria-label^="Step "]'),
    );
    expect(first!.readOnly).toBe(true);
    expect(second!.readOnly).toBe(false);
  });

  it('saves the name, icon and step titles trimmed', async () => {
    const { fixture, compiled, taskLibrary } = await setup(base);
    await fillNewRoutine(fixture);
    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingTaskName')!, '  Evening  ');
    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingTaskIcon')!, '  M  ');
    await typeSteps(fixture, ['  Brush teeth  ', '  Get dressed  ']);

    saveForm(compiled);
    await settle(fixture);

    expect(taskLibrary.createTaskTemplate).toHaveBeenCalledWith('child-1', {
      name: 'Evening',
      icon: 'M',
      color: '#10b981',
    });
    expect(taskLibrary.addSubtask).toHaveBeenNthCalledWith(
      1,
      'template-new',
      'Brush teeth',
      null,
      5,
    );
    expect(taskLibrary.addSubtask).toHaveBeenNthCalledWith(
      2,
      'template-new',
      'Get dressed',
      null,
      5,
    );
  });

  it.each([
    ['empty', ''],
    ['whitespace only', '   '],
  ])('falls back to the default icon when the icon is %s', async (_label, icon) => {
    const { fixture, compiled, taskLibrary } = await setup(base);
    await fillNewRoutine(fixture);
    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingTaskIcon')!, icon);
    await settle(fixture);

    saveForm(compiled);
    await settle(fixture);

    expect(taskLibrary.createTaskTemplate).toHaveBeenCalledWith(
      'child-1',
      expect.objectContaining({ icon: '📋' }),
    );
  });

  it('does nothing when the form is invalid', async () => {
    const { fixture, compiled, taskLibrary, changed } = await setup(base);
    await typeSteps(fixture, ['Brush teeth', '']);
    expect(saveButton(compiled).disabled).toBe(true);

    saveForm(compiled);
    await settle(fixture);

    expect(taskLibrary.createTaskTemplate).not.toHaveBeenCalled();
    expect(taskLibrary.addSubtask).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    expect(compiled.textContent).not.toContain('Unable to save the routine.');
  });

  it('does nothing without a child', async () => {
    const { fixture, compiled, taskLibrary, changed } = await setup({ ...base, children: [] });
    await fillNewRoutine(fixture);

    saveForm(compiled);
    await settle(fixture);

    expect(taskLibrary.createTaskTemplate).not.toHaveBeenCalled();
    expect(taskLibrary.addSubtask).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });

  it('starts over with a new template after switching routine away from a failed save', async () => {
    const existing = taskTemplate({ subtasks: twoSteps });
    const createTaskTemplate = vi
      .fn()
      .mockResolvedValueOnce(taskTemplate({ id: 'template-first' }))
      .mockResolvedValueOnce(taskTemplate({ id: 'template-second' }));
    const addSubtask = vi
      .fn()
      .mockResolvedValueOnce(taskTemplate())
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }))
      .mockResolvedValue(taskTemplate());
    const { fixture, compiled } = await setup(
      { ...base, templates: [{ childId: 'child-1', template: existing }] },
      { taskLibrary: { createTaskTemplate, addSubtask } },
    );
    const choice = compiled.querySelector<HTMLSelectElement>('#onboardingTaskTemplate')!;
    typeInto(choice, 'new');
    await settle(fixture);
    await fillNewRoutine(fixture);
    saveForm(compiled);
    await settle(fixture);
    expect(stepInputs(compiled)[0]!.readOnly).toBe(true);

    typeInto(choice, 'template-1');
    await settle(fixture);
    typeInto(choice, 'new');
    await settle(fixture);

    expect(stepInputs(compiled).map((input) => input.readOnly)).toEqual([false, false]);
    await fillNewRoutine(fixture);
    saveForm(compiled);
    await settle(fixture);

    expect(createTaskTemplate).toHaveBeenCalledTimes(2);
    expect(addSubtask).toHaveBeenNthCalledWith(3, 'template-second', 'Brush teeth', null, 5);
    expect(addSubtask).toHaveBeenNthCalledWith(4, 'template-second', 'Get dressed', null, 5);
  });

  it('adds every step to the other routine after switching to it from a failed save', async () => {
    const existing = taskTemplate({ id: 'template-old', subtasks: [twoSteps[0]!] });
    const addSubtask = vi
      .fn()
      .mockResolvedValueOnce(taskTemplate())
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }))
      .mockResolvedValue(taskTemplate());
    const { fixture, compiled, taskLibrary } = await setup(
      { ...base, templates: [{ childId: 'child-1', template: existing }] },
      { taskLibrary: { addSubtask } },
    );
    const choice = compiled.querySelector<HTMLSelectElement>('#onboardingTaskTemplate')!;
    typeInto(choice, 'new');
    await settle(fixture);
    await fillNewRoutine(fixture);
    saveForm(compiled);
    await settle(fixture);

    typeInto(choice, 'template-old');
    await settle(fixture);

    expect(stepInputs(compiled).map((input) => input.readOnly)).toEqual([false]);
    await typeSteps(fixture, ['Get dressed']);
    saveForm(compiled);
    await settle(fixture);

    expect(taskLibrary.createTaskTemplate).toHaveBeenCalledTimes(1);
    expect(addSubtask).toHaveBeenLastCalledWith('template-old', 'Get dressed', null, 5);
    expect(addSubtask).toHaveBeenCalledTimes(3);
  });

  it('saves a second new routine from scratch after a successful one', async () => {
    const createTaskTemplate = vi
      .fn()
      .mockResolvedValueOnce(taskTemplate({ id: 'template-first' }))
      .mockResolvedValueOnce(taskTemplate({ id: 'template-second' }));
    const { fixture, compiled, taskLibrary } = await setup(base, {
      taskLibrary: { createTaskTemplate },
    });
    await fillNewRoutine(fixture);
    saveForm(compiled);
    await settle(fixture);

    fixture.componentRef.setInput('setup', {
      ...base,
      templates: [
        {
          childId: 'child-1',
          template: taskTemplate({ id: 'template-first', name: 'Morning', subtasks: twoSteps }),
        },
      ],
    });
    await settle(fixture);
    typeInto(compiled.querySelector<HTMLSelectElement>('#onboardingTaskTemplate')!, 'new');
    await settle(fixture);
    expect(compiled.querySelector<HTMLInputElement>('#onboardingTaskName')!.value).toBe('');
    expect(stepInputs(compiled).map((input) => input.value)).toEqual(['', '']);

    await typeSteps(fixture, ['Pack bag', 'Put on shoes']);
    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingTaskName')!, 'Leaving');
    await settle(fixture);
    saveForm(compiled);
    await settle(fixture);

    expect(createTaskTemplate).toHaveBeenCalledTimes(2);
    expect(createTaskTemplate).toHaveBeenLastCalledWith(
      'child-1',
      expect.objectContaining({ name: 'Leaving' }),
    );
    expect(taskLibrary.addSubtask).toHaveBeenCalledTimes(4);
    expect(taskLibrary.addSubtask).toHaveBeenLastCalledWith(
      'template-second',
      'Put on shoes',
      null,
      5,
    );
  });

  describe('child and routine selection', () => {
    const two = [child(), child('child-2', 'Bo')];
    const tpl = (id: string, name = id, subtasks = twoSteps) =>
      taskTemplate({ id, name, subtasks });
    const choiceOf = (compiled: HTMLElement) =>
      compiled.querySelector<HTMLSelectElement>('#onboardingTaskTemplate')!;
    const childOf = (compiled: HTMLElement) =>
      compiled.querySelector<HTMLSelectElement>('#onboardingTaskChild')!;

    it('lists only the selected child routines', async () => {
      const { fixture, compiled } = await setup({
        ...base,
        children: two,
        templates: [
          { childId: 'child-1', template: tpl('t-ada', 'Ada morning') },
          { childId: 'child-2', template: tpl('t-bo', 'Bo morning') },
        ],
      });

      const names = () =>
        Array.from(choiceOf(compiled).options).map((option) => option.textContent!.trim());
      expect(names().some((name) => name.includes('Ada morning'))).toBe(true);
      expect(names().some((name) => name.includes('Bo morning'))).toBe(false);

      typeInto(childOf(compiled), 'child-2');
      await settle(fixture);

      expect(names().some((name) => name.includes('Bo morning'))).toBe(true);
      expect(names().some((name) => name.includes('Ada morning'))).toBe(false);
    });

    it('saves for the selected child', async () => {
      const { fixture, compiled, taskLibrary } = await setup({ ...base, children: two });

      typeInto(childOf(compiled), 'child-2');
      await settle(fixture);
      await fillNewRoutine(fixture);
      saveForm(compiled);
      await settle(fixture);

      expect(taskLibrary.createTaskTemplate).toHaveBeenCalledWith('child-2', expect.anything());
    });

    it('follows the children when a reload replaces the selected one', async () => {
      const { fixture, compiled } = await setup(base);

      fixture.componentRef.setInput('setup', { ...base, children: [child('child-2', 'Bo')] });
      await settle(fixture);

      expect(childOf(compiled).value).toBe('child-2');
    });

    it('keeps the selected child when a reload still has it', async () => {
      const state = { ...base, children: two };
      const { fixture, compiled } = await setup(state);
      typeInto(childOf(compiled), 'child-2');
      await settle(fixture);

      fixture.componentRef.setInput('setup', { ...state, hasScheduledRoutine: true });
      await settle(fixture);

      expect(childOf(compiled).value).toBe('child-2');
    });

    it('picks the new child routine, not the previous choice', async () => {
      const { fixture, compiled } = await setup({
        ...base,
        children: two,
        templates: [
          { childId: 'child-1', template: tpl('t-ada') },
          { childId: 'child-2', template: tpl('t-bo') },
        ],
      });
      expect(choiceOf(compiled).value).toBe('t-ada');

      typeInto(childOf(compiled), 'child-2');
      await settle(fixture);

      expect(choiceOf(compiled).value).toBe('t-bo');
    });

    it('picks the routine of the new child after leaving a new-routine choice', async () => {
      const { fixture, compiled } = await setup({
        ...base,
        children: two,
        templates: [{ childId: 'child-2', template: tpl('t-bo') }],
      });
      expect(choiceOf(compiled).value).toBe('new');

      typeInto(childOf(compiled), 'child-2');
      await settle(fixture);

      expect(choiceOf(compiled).value).toBe('t-bo');
    });

    it('leaves the saved rows editable and creates a fresh routine on the next save', async () => {
      const createTaskTemplate = vi
        .fn()
        .mockResolvedValueOnce(taskTemplate({ id: 'template-first' }))
        .mockResolvedValueOnce(taskTemplate({ id: 'template-second' }));
      const { fixture, compiled, taskLibrary } = await setup(base, {
        taskLibrary: { createTaskTemplate },
      });
      await fillNewRoutine(fixture);
      saveForm(compiled);
      await settle(fixture);

      expect(stepInputs(compiled).map((input) => input.readOnly)).toEqual([false, false]);
      await typeSteps(fixture, ['Brush teeth', 'Get dressed']);
      saveForm(compiled);
      await settle(fixture);

      expect(createTaskTemplate).toHaveBeenCalledTimes(2);
      expect(taskLibrary.addSubtask).toHaveBeenCalledTimes(4);
      expect(taskLibrary.addSubtask).toHaveBeenLastCalledWith(
        'template-second',
        'Get dressed',
        null,
        5,
      );
    });

    const reloadCases: [string, string[], string, string[], string][] = [
      ['new', ['t1'], 'new', ['t1', 't2'], 'new'],
      ['empty', ['t1', 't2'], '', ['t1', 't2', 't3'], ''],
      ['empty with a single routine left', ['t1', 't2'], '', ['t1'], ''],
      ['an existing routine that is kept', ['t1', 't2'], 't2', ['t1', 't2', 't3'], 't2'],
      ['an existing routine that is gone', ['t1', 't2'], 't2', ['t1'], 't1'],
    ];
    it.each(reloadCases)(
      'keeps the routine choice on reload for the same child: %s',
      async (_label, before, choice, after, expected) => {
        const withIds = (ids: string[]) => ({
          ...base,
          templates: ids.map((id) => ({ childId: 'child-1', template: tpl(id) })),
        });
        const { fixture, compiled } = await setup(withIds(before));
        if (choice !== '') {
          typeInto(choiceOf(compiled), choice);
          await settle(fixture);
        }
        expect(choiceOf(compiled).value).toBe(choice);

        fixture.componentRef.setInput('setup', withIds(after));
        await settle(fixture);

        expect(choiceOf(compiled).value).toBe(expected);
      },
    );

    it('asks for a routine with a disabled placeholder when several exist', async () => {
      const { compiled } = await setup({
        ...base,
        templates: [
          { childId: 'child-1', template: tpl('t1') },
          { childId: 'child-1', template: tpl('t2') },
        ],
      });

      const placeholder = choiceOf(compiled).querySelector<HTMLOptionElement>('option[value=""]');
      expect(placeholder).not.toBeNull();
      expect(placeholder!.disabled).toBe(true);
    });

    describe('with several routines and none chosen', () => {
      const several = {
        ...base,
        templates: [
          { childId: 'child-1', template: tpl('t1') },
          { childId: 'child-1', template: tpl('t2') },
        ],
      };

      it('shows no routine form', async () => {
        const { compiled, taskLibrary } = await setup(several);

        expect(choiceOf(compiled).value).toBe('');
        expect(
          choiceOf(compiled).querySelector<HTMLOptionElement>('option[value=""]')!.disabled,
        ).toBe(true);
        expect(stepInputs(compiled).length).toBe(0);
        expect(compiled.querySelector('#onboardingTaskName')).toBeNull();
        expect(buttonByText(compiled, 'Save routine')).toBeUndefined();
        expect(taskLibrary.createTaskTemplate).not.toHaveBeenCalled();
      });

      it('does nothing on save', async () => {
        const { fixture, taskLibrary, changed } = await setup(several);
        const instance = component(fixture);
        instance.rows.set([
          { title: 'Brush teeth', minutes: 5 },
          { title: 'Get dressed', minutes: 5 },
        ]);

        expect(instance.canSave()).toBe(false);
        await instance.save();
        await settle(fixture);

        expect(taskLibrary.createTaskTemplate).not.toHaveBeenCalled();
        expect(taskLibrary.addSubtask).not.toHaveBeenCalled();
        expect(changed).not.toHaveBeenCalled();
      });

      it('shows the matching form once a routine or a new one is chosen', async () => {
        const { fixture, compiled, taskLibrary } = await setup({
          ...base,
          templates: [
            { childId: 'child-1', template: tpl('t1') },
            { childId: 'child-1', template: tpl('t3', 'Short', [twoSteps[0]!]) },
          ],
        });

        typeInto(choiceOf(compiled), 't3');
        await settle(fixture);
        expect(stepInputs(compiled).length).toBe(1);
        expect(compiled.querySelector('#onboardingTaskName')).toBeNull();

        typeInto(choiceOf(compiled), 'new');
        await settle(fixture);
        expect(compiled.querySelector('#onboardingTaskName')).not.toBeNull();
        expect(compiled.querySelector('#onboardingTaskIcon')).not.toBeNull();
        expect(compiled.querySelector('app-color-swatch-picker')).not.toBeNull();
        expect(stepInputs(compiled).length).toBe(2);

        await fillNewRoutine(fixture);
        saveForm(compiled);
        await settle(fixture);

        expect(taskLibrary.createTaskTemplate).toHaveBeenCalledWith(
          'child-1',
          expect.objectContaining({ name: 'Morning' }),
        );
        expect(taskLibrary.addSubtask).toHaveBeenCalledTimes(2);
      });

      it('shows no form for a routine that already has enough steps', async () => {
        const { fixture, compiled } = await setup(several);

        typeInto(choiceOf(compiled), 't2');
        await settle(fixture);

        expect(stepInputs(compiled).length).toBe(0);
        expect(buttonByText(compiled, 'Save routine')).toBeUndefined();
      });
    });

    it('shows no step form for a routine with enough steps, and two rows for a new one', async () => {
      const { fixture, compiled } = await setup({
        ...base,
        templates: [{ childId: 'child-1', template: tpl('t1') }],
      });
      expect(compiled.querySelector('#onboardingTaskName')).toBeNull();
      expect(buttonByText(compiled, 'Save routine')).toBeUndefined();
      expect(stepInputs(compiled).length).toBe(0);

      typeInto(choiceOf(compiled), 'new');
      await settle(fixture);

      expect(compiled.querySelector('#onboardingTaskName')).not.toBeNull();
      expect(stepInputs(compiled).length).toBe(2);
    });

    it('does not schedule a routine with too few steps', async () => {
      const { fixture, calendars, changed } = await setup({
        ...base,
        templates: [{ childId: 'child-1', template: tpl('t1', 'Short', [twoSteps[0]!]) }],
      });

      await (fixture.componentInstance as unknown as { schedule(): Promise<void> }).schedule();
      await settle(fixture);

      expect(calendars.scheduleTaskFromTemplate).not.toHaveBeenCalled();
      expect(changed).not.toHaveBeenCalled();
    });
  });
});

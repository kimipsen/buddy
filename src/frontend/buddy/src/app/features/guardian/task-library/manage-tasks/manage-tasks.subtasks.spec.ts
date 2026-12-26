import { describe, expect, it, vi } from 'vitest';

import { TaskLibraryService, TaskTemplate } from '../../../../core/task-library.service';

import {
  subtask,
  template,
  setup,
  settle,
  findButtonByText,
  setInputValue,
  subtaskTitleInput,
  subtaskDurationInput,
  twoChildren,
  threeChildren,
  checklist,
  internals,
  deferred,
  lastButton,
} from '../../../../../testing/manage-tasks-fixture';

describe('ManageTasks (subtasks, reordering and copying)', () => {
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

      it('starts with the duration of the subtask being edited', async () => {
        const { fixture, compiled, taskLibrary } = await startEdit([
          template({ subtasks: [subtask({ durationMinutes: 25 })] }),
        ]);

        findButtonByText(compiled, 'Save')!.click();
        await settle(fixture);

        expect(taskLibrary.updateSubtask).toHaveBeenCalledExactlyOnceWith(
          'template-1',
          'subtask-1',
          'Brush teeth',
          '🪥',
          25,
          [],
        );
      });

      it('forgets an earlier error when a subtask edit starts', async () => {
        const { fixture, compiled } = await setupExpanded(undefined, {
          removeSubtask: vi.fn(async () => Promise.reject(new Error('boom'))),
        });
        findButtonByText(compiled, 'Remove')!.click();
        await settle(fixture);
        expect(compiled.textContent).toContain('Unable to remove this subtask.');

        findButtonByText(compiled, 'Edit')!.click();
        await settle(fixture);

        expect(compiled.textContent).not.toContain('Unable to remove this subtask.');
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

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { Subtask, TaskTemplate } from '../../../../core/task-library.service';
import { describeSearchPicker } from '../../../../../testing/search-picker-specs';
import { TaskPicker } from './task-picker';

describe('TaskPicker', () => {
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

  const getReady = template({
    id: 'template-1',
    name: 'Get ready for school',
    icon: '🎒',
    subtasks: [
      subtask({ id: 's1' }),
      subtask({ id: 's2', durationMinutes: 10 }),
      subtask({ id: 's3', durationMinutes: 20 }),
    ],
    totalDurationMinutes: 35,
  });
  const bedtime = template({
    id: 'template-2',
    name: 'Bedtime routine',
    icon: '🌙',
    subtasks: [subtask({ id: 's4', durationMinutes: 90 })],
    totalDurationMinutes: 90,
  });
  const chores = template({
    id: 'template-3',
    name: 'Weekend chores',
    icon: '🧹',
    subtasks: [],
    totalDurationMinutes: 0,
  });

  async function setup(
    options: { templates?: TaskTemplate[]; templateId?: string; disabled?: boolean } = {},
  ) {
    await TestBed.configureTestingModule({ imports: [TaskPicker] }).compileComponents();

    const fixture = TestBed.createComponent(TaskPicker);
    const onTemplateIdChange = vi.fn();
    fixture.componentInstance.templateIdChange.subscribe(onTemplateIdChange);

    fixture.componentRef.setInput('templates', options.templates ?? [getReady, bedtime, chores]);
    fixture.componentRef.setInput('templateId', options.templateId ?? '');
    fixture.componentRef.setInput('disabled', options.disabled ?? false);
    fixture.detectChanges();

    return { fixture, compiled: fixture.nativeElement as HTMLElement, onTemplateIdChange };
  }

  function textInput(compiled: HTMLElement): HTMLInputElement {
    return compiled.querySelector('input')!;
  }

  function fireEvent(fixture: ComponentFixture<TaskPicker>, event: Event): void {
    textInput(fixture.nativeElement as HTMLElement).dispatchEvent(event);
    fixture.detectChanges();
  }

  function openDropdown(fixture: ComponentFixture<TaskPicker>): void {
    fireEvent(fixture, new Event('focus'));
  }

  function typeQuery(fixture: ComponentFixture<TaskPicker>, value: string): void {
    const input = textInput(fixture.nativeElement as HTMLElement);
    input.value = value;
    fireEvent(fixture, new Event('input'));
  }

  // Types more text after whatever the field currently shows, as a key press does: the closed
  // picker shows the selection's label, so this appends to the label rather than replacing it.
  function appendToQuery(fixture: ComponentFixture<TaskPicker>, text: string): void {
    const input = textInput(fixture.nativeElement as HTMLElement);
    input.value += text;
    fireEvent(fixture, new Event('input'));
  }

  function pressKey(fixture: ComponentFixture<TaskPicker>, key: string): void {
    pressKeyAndGetEvent(fixture, key);
  }

  // Bubbles like a real key press (Escape is handled on the component host) and is cancelable, as
  // a browser's is: only a cancelable event reports defaultPrevented.
  function pressKeyAndGetEvent(fixture: ComponentFixture<TaskPicker>, key: string): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    fireEvent(fixture, event);
    return event;
  }

  function optionButtons(compiled: HTMLElement): HTMLButtonElement[] {
    return Array.from(compiled.querySelectorAll('ul li button'));
  }

  function findTemplateOption(compiled: HTMLElement, name: string): HTMLButtonElement {
    return optionButtons(compiled).find((button) => button.textContent?.includes(name))!;
  }

  // The names of the templates the open list shows, in list order (the "no template" option is
  // left out).
  function listedNames(compiled: HTMLElement): string[] {
    return ['Get ready for school', 'Bedtime routine', 'Weekend chores'].filter(
      (name) => findTemplateOption(compiled, name) !== undefined,
    );
  }

  function clickOption(fixture: ComponentFixture<TaskPicker>, name: string): void {
    const compiled = fixture.nativeElement as HTMLElement;
    findTemplateOption(compiled, name).click();
    fixture.detectChanges();
  }

  describeSearchPicker(async (items, selectedId) => {
    await TestBed.configureTestingModule({ imports: [TaskPicker] }).compileComponents();

    const fixture = TestBed.createComponent(TaskPicker);
    const emitted = vi.fn();
    fixture.componentInstance.templateIdChange.subscribe(emitted);

    fixture.componentRef.setInput(
      'templates',
      items.map((item) => template({ id: item.id, name: item.name, icon: item.icon })),
    );
    fixture.componentRef.setInput('templateId', selectedId);
    fixture.detectChanges();

    return { fixture, emitted };
  });

  describe('editing a picture-symbol label in a closed picker', () => {
    it('replaces the whole name, which has no icon prefix', async () => {
      const picture = template({ id: 'pic', name: 'Brush teeth', icon: 'pictogram:brush-teeth' });
      const { fixture, compiled } = await setup({ templateId: 'pic', templates: [picture] });
      openDropdown(fixture);
      pressKey(fixture, 'Escape');
      expect(textInput(compiled).value).toBe('Brush teeth');

      textInput(compiled).select();
      fireEvent(fixture, new Event('beforeinput'));
      typeQuery(fixture, 'Brush');

      expect(textInput(compiled).value).toBe('Brush');
      expect(optionButtons(compiled)[1].textContent).toContain('Brush teeth');
    });
  });

  describe('closed display value', () => {
    it('shows nothing when no template is selected', async () => {
      const { compiled } = await setup({ templateId: '' });

      expect(textInput(compiled).value).toBe('');
    });

    it("shows the selected template's icon and name", async () => {
      const { compiled } = await setup({ templateId: 'template-2' });

      expect(textInput(compiled).value).toBe('🌙 Bedtime routine');
    });

    it('shows nothing when templateId does not match any template in the list', async () => {
      const { compiled } = await setup({ templateId: 'does-not-exist' });

      expect(textInput(compiled).value).toBe('');
    });

    it('renders the native input as disabled and does not open the dropdown on focus', async () => {
      const { fixture, compiled } = await setup({ disabled: true });

      expect(textInput(compiled).disabled).toBe(true);

      openDropdown(fixture);

      expect(compiled.querySelector('ul')).toBeFalsy();
    });
  });

  describe('opening the dropdown', () => {
    it('renders the "no template" option followed by every template with its icon and name', async () => {
      const { fixture, compiled } = await setup({ templateId: 'template-2' });

      openDropdown(fixture);

      const labels = optionButtons(compiled).map((button) =>
        button.textContent!.replace(/\s+/g, ' ').trim(),
      );
      expect(labels[0]).toBe('No template');
      expect(labels[1]).toContain('🎒 Get ready for school');
      expect(labels[2]).toContain('🌙 Bedtime routine');
      expect(labels[3]).toContain('🧹 Weekend chores');
    });

    it("shows each template's subtask count and total duration alongside its name", async () => {
      const { fixture, compiled } = await setup();

      openDropdown(fixture);

      expect(findTemplateOption(compiled, 'Get ready for school').textContent).toContain(
        '3 steps, 35m',
      );
      expect(findTemplateOption(compiled, 'Bedtime routine').textContent).toContain(
        '1 steps, 1h 30m',
      );
      expect(findTemplateOption(compiled, 'Weekend chores').textContent).toContain('0 steps, 0m');
    });

    it("shows a packing list's item count instead of a duration", async () => {
      const bag = template({
        id: 'template-4',
        name: 'School bag',
        kind: 'Checklist',
        subtasks: [
          subtask({ id: 's5', durationMinutes: 0 }),
          subtask({ id: 's6', durationMinutes: 0 }),
        ],
      });
      const { fixture, compiled } = await setup({ templates: [bag] });

      openDropdown(fixture);

      const text = findTemplateOption(compiled, 'School bag').textContent ?? '';
      expect(text).toContain('2 items');
      expect(text).not.toContain('steps');
    });

    it('clears the visible text so the input starts blank even when a template was already selected', async () => {
      const { fixture, compiled } = await setup({ templateId: 'template-2' });

      openDropdown(fixture);

      expect(textInput(compiled).value).toBe('');
    });

    // Same placement as the meal picker (core/dropdown-position.ts); jsdom's viewport is 1024x768.
    it('flips the fixed list above the picker when there is no room below, at least 16rem wide', async () => {
      const { fixture, compiled } = await setup();
      vi.spyOn(compiled, 'getBoundingClientRect').mockReturnValue(
        DOMRect.fromRect({ x: 40, y: 700, width: 160, height: 32 }),
      );

      openDropdown(fixture);

      const list = compiled.querySelector('ul')!;
      expect(list.style.position).toBe('fixed');
      // Above the sticky header and the phone tab bar (both z-30).
      expect(list.classList).toContain('z-40');
      expect(list.style.top).toBe('');
      expect(list.style.bottom).toBe('72px');
      expect(list.style.width).toBe('256px');
    });
  });

  describe('filtering', () => {
    it('filters the option list to templates whose name contains the query, case-insensitively', async () => {
      const { fixture, compiled } = await setup();

      openDropdown(fixture);
      typeQuery(fixture, 'BED');

      const labels = optionButtons(compiled).map((button) => button.textContent!.trim());
      expect(labels).toHaveLength(2);
      expect(labels[1]).toContain('Bedtime routine');
    });

    it('shows a "no matches" message and no template options when nothing matches', async () => {
      const { fixture, compiled } = await setup();

      openDropdown(fixture);
      typeQuery(fixture, 'pizza');

      expect(optionButtons(compiled)).toHaveLength(1);
      expect(compiled.textContent).toContain('No templates match.');
    });
  });

  describe('selecting a template', () => {
    it('emits the id of the clicked template', async () => {
      const { fixture, onTemplateIdChange } = await setup({ templateId: '' });

      openDropdown(fixture);
      clickOption(fixture, 'Bedtime routine');

      expect(onTemplateIdChange).toHaveBeenCalledExactlyOnceWith('template-2');
    });

    it('closes the dropdown after selecting a template', async () => {
      const { fixture, compiled } = await setup({ templateId: '' });

      openDropdown(fixture);
      clickOption(fixture, 'Bedtime routine');

      expect(compiled.querySelector('ul')).toBeFalsy();
    });

    it('emits an empty string when choosing "no template"', async () => {
      const { fixture, onTemplateIdChange } = await setup({ templateId: 'template-1' });

      openDropdown(fixture);
      clickOption(fixture, 'No template');

      expect(onTemplateIdChange).toHaveBeenCalledExactlyOnceWith('');
    });

    it('does not emit when re-selecting the already-selected template', async () => {
      const { fixture, onTemplateIdChange } = await setup({ templateId: 'template-2' });

      openDropdown(fixture);
      clickOption(fixture, 'Bedtime routine');

      expect(onTemplateIdChange).not.toHaveBeenCalled();
    });
  });

  describe('keyboard interaction', () => {
    it('Escape closes the dropdown without emitting', async () => {
      const { fixture, compiled, onTemplateIdChange } = await setup({ templateId: '' });

      openDropdown(fixture);
      pressKey(fixture, 'Escape');

      expect(compiled.querySelector('ul')).toBeFalsy();
      expect(onTemplateIdChange).not.toHaveBeenCalled();
    });

    it('Enter selects the first template in the (unfiltered) list', async () => {
      const { fixture, onTemplateIdChange } = await setup({ templateId: '' });

      openDropdown(fixture);
      pressKey(fixture, 'Enter');

      expect(onTemplateIdChange).toHaveBeenCalledExactlyOnceWith('template-1');
    });

    it('Enter does nothing when the filter matches no template', async () => {
      const { fixture, onTemplateIdChange } = await setup({ templateId: '' });

      openDropdown(fixture);
      typeQuery(fixture, 'pizza');
      pressKey(fixture, 'Enter');

      expect(onTemplateIdChange).not.toHaveBeenCalled();
    });

    it('has template-1 as the first template, so the closed-list cases are not vacuous', () => {
      expect(getReady.id).toBe('template-1');
    });

    it('Enter with the list open and a match prevents the form submission', async () => {
      const { fixture, compiled, onTemplateIdChange } = await setup({ templateId: '' });

      openDropdown(fixture);
      const event = pressKeyAndGetEvent(fixture, 'Enter');

      expect(event.defaultPrevented).toBe(true);
      expect(onTemplateIdChange).toHaveBeenCalledExactlyOnceWith('template-1');
      expect(compiled.querySelector('ul')).toBeFalsy();
    });

    it('Enter with the list open and a filtered match prevents the form submission', async () => {
      const { fixture, onTemplateIdChange } = await setup({ templateId: '' });

      openDropdown(fixture);
      typeQuery(fixture, 'chores');
      const event = pressKeyAndGetEvent(fixture, 'Enter');

      expect(event.defaultPrevented).toBe(true);
      expect(onTemplateIdChange).toHaveBeenCalledExactlyOnceWith('template-3');
    });

    it('Enter with the list open and no match prevents the form submission and keeps the selection', async () => {
      const { fixture, onTemplateIdChange } = await setup({ templateId: 'template-2' });

      openDropdown(fixture);
      typeQuery(fixture, 'pizza');
      const event = pressKeyAndGetEvent(fixture, 'Enter');

      expect(event.defaultPrevented).toBe(true);
      expect(onTemplateIdChange).not.toHaveBeenCalled();
    });

    it('Enter with the list closed does not prevent the default', async () => {
      const { fixture } = await setup({ templateId: 'template-2' });

      const event = pressKeyAndGetEvent(fixture, 'Enter');

      expect(event.defaultPrevented).toBe(false);
    });

    it('Enter after Escape closed the list does not prevent the default', async () => {
      const { fixture } = await setup({ templateId: 'template-2' });
      openDropdown(fixture);
      typeQuery(fixture, 'pizza');

      pressKey(fixture, 'Escape');
      const event = pressKeyAndGetEvent(fixture, 'Enter');

      expect(event.defaultPrevented).toBe(false);
    });

    it('does nothing on Enter when the picker was never opened', async () => {
      const { fixture, onTemplateIdChange } = await setup({ templateId: 'template-2' });

      pressKey(fixture, 'Enter');

      expect(onTemplateIdChange).not.toHaveBeenCalled();
    });

    it('does nothing on Enter after Escape closed a filtered list', async () => {
      const { fixture, onTemplateIdChange } = await setup({ templateId: 'template-2' });
      openDropdown(fixture);
      typeQuery(fixture, 'pizza');

      pressKey(fixture, 'Escape');
      pressKey(fixture, 'Enter');

      expect(onTemplateIdChange).not.toHaveBeenCalled();
    });

    it('typing in a closed picker reopens the list and Enter picks the first match', async () => {
      const { fixture, compiled, onTemplateIdChange } = await setup({ templateId: '' });

      typeQuery(fixture, 'chores'); // dispatches only `input`, so the picker starts closed
      expect(listedNames(compiled)).toEqual(['Weekend chores']);
      pressKey(fixture, 'Enter');

      expect(onTemplateIdChange).toHaveBeenCalledExactlyOnceWith('template-3');
    });

    it('does nothing on Enter after a selection closed the list', async () => {
      const { fixture, compiled, onTemplateIdChange } = await setup({ templateId: '' });
      openDropdown(fixture);
      findTemplateOption(compiled, 'Bedtime routine').click();
      fixture.detectChanges();

      pressKey(fixture, 'Enter');

      expect(onTemplateIdChange).toHaveBeenCalledTimes(1);
      expect(onTemplateIdChange).toHaveBeenCalledWith('template-2');
    });

    it('keeps the shown value unchanged on Enter on a closed picker', async () => {
      const { fixture, compiled, onTemplateIdChange } = await setup({ templateId: 'template-2' });

      pressKey(fixture, 'Enter');

      expect(textInput(compiled).value).toBe('🌙 Bedtime routine');
      expect(onTemplateIdChange).not.toHaveBeenCalled();
    });
  });

  describe('typing in a closed picker', () => {
    function reselect(fixture: ComponentFixture<TaskPicker>, templateId: string): void {
      // The parent feeds the emitted id back in, which is what makes the closed field show it.
      fixture.componentRef.setInput('templateId', templateId);
      fixture.detectChanges();
    }

    it('reopens the list with the single typed character as the query', async () => {
      const { fixture, compiled } = await setup({ templateId: '' });

      typeQuery(fixture, 'w');

      expect(listedNames(compiled)).toEqual(['Weekend chores']);
      expect(textInput(compiled).value).toBe('w');
    });

    it('does nothing on Enter without typing after Escape', async () => {
      const { fixture, onTemplateIdChange } = await setup({ templateId: 'template-2' });
      openDropdown(fixture);
      pressKey(fixture, 'Escape');

      pressKey(fixture, 'Enter');

      expect(onTemplateIdChange).not.toHaveBeenCalled();
    });

    it('does nothing on Enter without typing after a pick with Enter', async () => {
      const { fixture, onTemplateIdChange } = await setup({ templateId: '' });
      openDropdown(fixture);
      pressKey(fixture, 'Enter');

      pressKey(fixture, 'Enter');

      expect(onTemplateIdChange).toHaveBeenCalledTimes(1);
    });

    it('reopens when typing after a pick with Enter', async () => {
      const { fixture, compiled } = await setup({ templateId: '' });
      openDropdown(fixture);
      pressKey(fixture, 'Enter');
      expect(compiled.querySelector('ul')).toBeFalsy();

      typeQuery(fixture, 'chores');

      expect(listedNames(compiled)).toEqual(['Weekend chores']);
    });

    it('reopens when typing after Escape', async () => {
      const { fixture, compiled } = await setup({ templateId: '' });
      openDropdown(fixture);
      pressKey(fixture, 'Escape');
      expect(compiled.querySelector('ul')).toBeFalsy();

      typeQuery(fixture, 'chores');

      expect(listedNames(compiled)).toEqual(['Weekend chores']);
    });

    it('stays closed when the picker is disabled', async () => {
      const { fixture, compiled } = await setup({ disabled: true });

      typeQuery(fixture, 'chores');

      expect(compiled.querySelector('ul')).toBeFalsy();
    });

    it('does not reposition or reset an open picker while typing', async () => {
      const { fixture, compiled } = await setup();
      const rect = vi
        .spyOn(compiled, 'getBoundingClientRect')
        .mockReturnValue(DOMRect.fromRect({ x: 40, y: 100, width: 160, height: 32 }));
      openDropdown(fixture);
      typeQuery(fixture, 'b');
      const firstTop = compiled.querySelector('ul')!.style.top;

      rect.mockReturnValue(DOMRect.fromRect({ x: 40, y: 300, width: 160, height: 32 }));
      typeQuery(fixture, 'be');

      expect(textInput(compiled).value).toBe('be');
      expect(listedNames(compiled)).toEqual(['Bedtime routine']);
      expect(compiled.querySelector('ul')!.style.top).toBe(firstTop);
      expect(rect).toHaveBeenCalledTimes(1);
    });

    describe('with a template selected', () => {
      it('treats text typed after the label as the query alone', async () => {
        const { fixture, compiled } = await setup({ templateId: 'template-2' });

        appendToQuery(fixture, 'w');

        expect(listedNames(compiled)).toEqual(['Weekend chores']);
        expect(textInput(compiled).value).toBe('w');
      });

      it('picks the first match on Enter', async () => {
        const { fixture, onTemplateIdChange } = await setup({ templateId: 'template-2' });

        appendToQuery(fixture, 'w');
        pressKey(fixture, 'Enter');

        expect(onTemplateIdChange).toHaveBeenCalledExactlyOnceWith('template-3');
      });

      it('treats text typed after the label as the query alone after a pick with Enter', async () => {
        const { fixture, compiled, onTemplateIdChange } = await setup({ templateId: '' });
        openDropdown(fixture);
        typeQuery(fixture, 'chores');
        pressKey(fixture, 'Enter');
        reselect(fixture, onTemplateIdChange.mock.calls[0][0]);
        expect(textInput(compiled).value).toBe('🧹 Weekend chores');

        appendToQuery(fixture, 'c');

        expect(listedNames(compiled)).toEqual(['Get ready for school', 'Weekend chores']);
        expect(textInput(compiled).value).toBe('c');
      });

      it('treats text typed after the label as the query alone after Escape', async () => {
        const { fixture, compiled } = await setup({ templateId: 'template-3' });
        openDropdown(fixture);
        pressKey(fixture, 'Escape');
        expect(textInput(compiled).value).toBe('🧹 Weekend chores');

        appendToQuery(fixture, 'c');

        expect(listedNames(compiled)).toEqual(['Get ready for school', 'Weekend chores']);
        expect(textInput(compiled).value).toBe('c');
      });

      it('lists every template when the whole selection text is deleted', async () => {
        const { fixture, compiled } = await setup({ templateId: 'template-2' });

        typeQuery(fixture, '');

        expect(listedNames(compiled)).toEqual([
          'Get ready for school',
          'Bedtime routine',
          'Weekend chores',
        ]);
      });

      it('searches the name without the icon when one character is deleted from the label', async () => {
        const { fixture, compiled, onTemplateIdChange } = await setup({
          templateId: 'template-2',
        });

        typeQuery(fixture, '🌙 Bedtime routin');

        expect(listedNames(compiled)).toEqual(['Bedtime routine']);
        expect(textInput(compiled).value).toBe('Bedtime routin');

        pressKey(fixture, 'Enter');

        expect(onTemplateIdChange).not.toHaveBeenCalled();
      });

      it('searches the name without the icon when a character is inserted inside the label', async () => {
        const { fixture, compiled, onTemplateIdChange } = await setup({
          templateId: 'template-2',
        });

        typeQuery(fixture, '🌙 Bedtxime routine');

        expect(optionButtons(compiled)).toHaveLength(1);
        expect(compiled.textContent).toContain('No templates match.');
        expect(textInput(compiled).value).toBe('Bedtxime routine');

        pressKey(fixture, 'Enter');

        expect(onTemplateIdChange).not.toHaveBeenCalled();
      });
    });
  });

  describe('Escape from inside the list', () => {
    it('closes the dropdown and hands focus back to the input without reopening it', async () => {
      const { fixture, compiled, onTemplateIdChange } = await setup({ templateId: '' });

      openDropdown(fixture);
      const option = findTemplateOption(compiled, 'Bedtime routine');
      option.focus();
      option.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();

      expect(compiled.querySelector('ul')).toBeFalsy();
      expect(document.activeElement).toBe(textInput(compiled));
      expect(onTemplateIdChange).not.toHaveBeenCalled();
    });

    it('leaves focus alone on Escape while the dropdown is closed', async () => {
      const { fixture, compiled } = await setup({ templateId: '' });

      pressKey(fixture, 'Escape');

      expect(compiled.querySelector('ul')).toBeFalsy();
      expect(document.activeElement).not.toBe(textInput(compiled));
    });
  });

  describe('clicking outside', () => {
    it('hides the pointer-only backdrop from assistive tech', async () => {
      const { fixture, compiled } = await setup({ templateId: '' });

      openDropdown(fixture);

      expect(compiled.querySelector('.fixed.inset-0')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('stays open when clicking inside the list but not on an option', async () => {
      const { fixture, compiled } = await setup({ templateId: '' });

      openDropdown(fixture);
      compiled.querySelector<HTMLElement>('ul')!.click();
      fixture.detectChanges();

      expect(compiled.querySelector('ul')).toBeTruthy();
    });

    it('closes the dropdown when clicking the backdrop overlay', async () => {
      const { fixture, compiled } = await setup({ templateId: '' });

      openDropdown(fixture);
      const backdrop = compiled.querySelector('.fixed.inset-0') as HTMLElement;
      expect(backdrop).toBeTruthy();

      backdrop.click();
      fixture.detectChanges();

      expect(compiled.querySelector('ul')).toBeFalsy();
    });
  });
});

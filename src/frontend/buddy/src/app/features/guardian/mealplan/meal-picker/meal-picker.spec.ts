import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { Meal } from '../../../../core/mealplans.service';
import { describeSearchPicker } from '../../../../../testing/search-picker-specs';
import { MealPicker } from './meal-picker';

describe('MealPicker', () => {
  function meal(overrides: Partial<Meal> = {}): Meal {
    return {
      id: 'meal-1',
      name: 'Pancakes',
      description: '',
      icon: '🥞',
      color: '#fff',
      isArchived: false,
      ratings: [],
      createdBy: 'guardian-1',
      lastModifiedBy: 'guardian-1',
      eatingOut: 'None',
      recipe: null,
      ...overrides,
    };
  }

  const pancakes = meal();
  const tacos = meal({ id: 'meal-2', name: 'Tacos', icon: '🌮' });
  const soup = meal({ id: 'meal-3', name: 'Tomato Soup', icon: '🍅' });

  async function setup(
    options: { meals?: Meal[]; mealId?: string; disabled?: boolean; showRecipes?: boolean } = {},
  ) {
    await TestBed.configureTestingModule({ imports: [MealPicker] }).compileComponents();

    const fixture = TestBed.createComponent(MealPicker);
    const onMealIdChange = vi.fn();
    fixture.componentInstance.mealIdChange.subscribe(onMealIdChange);

    fixture.componentRef.setInput('meals', options.meals ?? [pancakes, tacos, soup]);
    fixture.componentRef.setInput('mealId', options.mealId ?? '');
    fixture.componentRef.setInput('disabled', options.disabled ?? false);
    fixture.componentRef.setInput('showRecipes', options.showRecipes ?? false);
    fixture.detectChanges();

    return { fixture, compiled: fixture.nativeElement as HTMLElement, onMealIdChange };
  }

  // setup() always sets mealId, disabled and showRecipes, so the inputs' own defaults never run.
  // This leaves them unset, as a parent template that omits the bindings would.
  async function setupWithDefaults(meals: Meal[] = [pancakes, tacos, soup]) {
    await TestBed.configureTestingModule({ imports: [MealPicker] }).compileComponents();

    const fixture = TestBed.createComponent(MealPicker);
    const onMealIdChange = vi.fn();
    fixture.componentInstance.mealIdChange.subscribe(onMealIdChange);

    fixture.componentRef.setInput('meals', meals);
    fixture.detectChanges();

    return { fixture, compiled: fixture.nativeElement as HTMLElement, onMealIdChange };
  }

  function textInput(compiled: HTMLElement): HTMLInputElement {
    return compiled.querySelector('input')!;
  }

  // Everything in MealPicker is driven by plain signals/computed (no promises, no HttpClient), so
  // there's no async work to wait out -- but Angular's zoneless event-listener wrapper only
  // *schedules* change detection after a handler runs rather than applying it inline, so the DOM
  // needs an explicit detectChanges() call after each dispatched event to reflect it synchronously.
  function fireEvent(fixture: ComponentFixture<MealPicker>, event: Event): void {
    textInput(fixture.nativeElement as HTMLElement).dispatchEvent(event);
    fixture.detectChanges();
  }

  function openDropdown(fixture: ComponentFixture<MealPicker>): void {
    fireEvent(fixture, new Event('focus'));
  }

  function typeQuery(fixture: ComponentFixture<MealPicker>, value: string): void {
    const input = textInput(fixture.nativeElement as HTMLElement);
    input.value = value;
    fireEvent(fixture, new Event('input'));
  }

  // Types more text after whatever the field currently shows, as a key press does: the closed
  // picker shows the selection's label, so this appends to the label rather than replacing it.
  function appendToQuery(fixture: ComponentFixture<MealPicker>, text: string): void {
    const input = textInput(fixture.nativeElement as HTMLElement);
    input.value += text;
    fireEvent(fixture, new Event('input'));
  }

  function pressKey(fixture: ComponentFixture<MealPicker>, key: string): void {
    pressKeyAndGetEvent(fixture, key);
  }

  // Bubbles like a real key press (Escape is handled on the component host) and is cancelable, as
  // a browser's is: only a cancelable event reports defaultPrevented.
  function pressKeyAndGetEvent(fixture: ComponentFixture<MealPicker>, key: string): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    fireEvent(fixture, event);
    return event;
  }

  function clickOption(fixture: ComponentFixture<MealPicker>, name: string): void {
    const compiled = fixture.nativeElement as HTMLElement;
    findMealOption(compiled, name).click();
    fixture.detectChanges();
  }

  // The "not planned" option is always the first <li>, followed by one <li> per (filtered) meal.
  function optionButtons(compiled: HTMLElement): HTMLButtonElement[] {
    return Array.from(compiled.querySelectorAll('ul li button'));
  }

  function optionLabels(compiled: HTMLElement): string[] {
    return optionButtons(compiled).map((button) => button.textContent!.trim().replace(/\s+/g, ' '));
  }

  function findMealOption(compiled: HTMLElement, name: string): HTMLButtonElement {
    return optionButtons(compiled).find((button) => button.textContent?.includes(name))!;
  }

  describeSearchPicker(async (items, selectedId) => {
    await TestBed.configureTestingModule({ imports: [MealPicker] }).compileComponents();

    const fixture = TestBed.createComponent(MealPicker);
    const emitted = vi.fn();
    fixture.componentInstance.mealIdChange.subscribe(emitted);

    fixture.componentRef.setInput(
      'meals',
      items.map((item) => meal({ id: item.id, name: item.name, icon: item.icon })),
    );
    fixture.componentRef.setInput('mealId', selectedId);
    fixture.detectChanges();

    return { fixture, emitted };
  });

  describe('editing a picture-symbol label in a closed picker', () => {
    it('replaces the whole name, which has no icon prefix', async () => {
      const picture = meal({ id: 'pic', name: 'Brush teeth', icon: 'pictogram:brush-teeth' });
      const { fixture, compiled } = await setup({ mealId: 'pic', meals: [picture] });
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
    it('shows nothing when no meal is selected', async () => {
      const { compiled } = await setup({ mealId: '' });

      expect(textInput(compiled).value).toBe('');
    });

    it("shows the selected meal's icon and name", async () => {
      const { compiled } = await setup({ mealId: 'meal-2' });

      expect(textInput(compiled).value).toBe('🌮 Tacos');
    });

    it('shows nothing when mealId does not match any meal in the list', async () => {
      const { compiled } = await setup({ mealId: 'does-not-exist' });

      expect(textInput(compiled).value).toBe('');
    });

    it('is enabled and opens on focus when disabled is not set', async () => {
      const { fixture, compiled } = await setupWithDefaults();

      expect(textInput(compiled).disabled).toBe(false);

      openDropdown(fixture);

      expect(compiled.querySelector('ul')).toBeTruthy();
    });

    it.each([
      ['an empty icon', ''],
      ['a pictogram icon', 'pictogram:brush-teeth'],
    ])('shows just the name, with no leading space, for %s', async (_label, icon) => {
      const porridge = meal({ id: 'meal-5', name: 'Porridge', icon });
      const { compiled } = await setup({ meals: [porridge], mealId: porridge.id });

      expect(textInput(compiled).value).toBe('Porridge');
    });

    it('renders the native input as disabled and does not open the dropdown on focus', async () => {
      const { fixture, compiled } = await setup({ disabled: true });

      expect(textInput(compiled).disabled).toBe(true);

      openDropdown(fixture);

      expect(compiled.querySelector('ul')).toBeFalsy();
    });
  });

  describe('opening the dropdown', () => {
    it('renders the "not planned" option followed by every meal, showing icon and name', async () => {
      const { fixture, compiled } = await setup({ mealId: 'meal-2' });

      openDropdown(fixture);

      expect(optionLabels(compiled)).toEqual([
        'Not planned',
        '🥞 Pancakes',
        '🌮 Tacos',
        '🍅 Tomato Soup',
      ]);
    });

    it('clears the visible text so the input starts blank even when a meal was already selected', async () => {
      const { fixture, compiled } = await setup({ mealId: 'meal-2' });

      openDropdown(fixture);

      expect(textInput(compiled).value).toBe('');
    });
  });

  // The list is `position: fixed`, so it doesn't scroll with the page: it has to open where it
  // fits. jsdom has no layout, so the picker's box is stubbed; the viewport is jsdom's 1024x768.
  describe('placing the dropdown in the viewport', () => {
    async function openAt(top: number) {
      const { fixture, compiled } = await setup();
      vi.spyOn(compiled, 'getBoundingClientRect').mockReturnValue(
        DOMRect.fromRect({ x: 40, y: top, width: 160, height: 32 }),
      );

      openDropdown(fixture);

      return compiled.querySelector('ul')!;
    }

    it('opens below the picker when the list fits there', async () => {
      const list = await openAt(100);

      expect(list.style.position).toBe('fixed');
      // Above the sticky header and the phone tab bar (both z-30).
      expect(list.classList).toContain('z-40');
      expect(list.style.top).toBe('136px');
      expect(list.style.bottom).toBe('');
      expect(list.style.left).toBe('40px');
      // Never narrower than 12rem, even next to a narrower input.
      expect(list.style.width).toBe('192px');
      expect(list.style.maxHeight).toBe('224px');
    });

    it('flips above the picker when there is no room below, so no option is off screen', async () => {
      const list = await openAt(700);

      expect(list.style.top).toBe('');
      // 768 - 700 + 4: the list's bottom edge sits just above the input.
      expect(list.style.bottom).toBe('72px');
      expect(list.style.maxHeight).toBe('224px');
    });
  });

  describe('filtering', () => {
    it.each([
      {
        description:
          'filters the option list to meals whose name contains the query, case-insensitively',
        query: 'TAC',
        expected: ['Not planned', '🌮 Tacos'],
      },
      {
        description: 'matches on a substring anywhere in the name, not only a prefix',
        query: 'soup',
        expected: ['Not planned', '🍅 Tomato Soup'],
      },
      {
        description: 'ignores leading/trailing whitespace in the query',
        query: '  taco  ',
        expected: ['Not planned', '🌮 Tacos'],
      },
    ])('$description', async ({ query, expected }) => {
      const { fixture, compiled } = await setup();

      openDropdown(fixture);
      typeQuery(fixture, query);

      expect(optionLabels(compiled)).toEqual(expected);
    });

    it('shows every meal again once the query is cleared', async () => {
      const { fixture, compiled } = await setup();

      openDropdown(fixture);
      typeQuery(fixture, 'tac');
      typeQuery(fixture, '');

      expect(optionButtons(compiled)).toHaveLength(4);
    });

    it('shows a "no matches" message and no meal options when nothing matches', async () => {
      const { fixture, compiled } = await setup();

      openDropdown(fixture);
      typeQuery(fixture, 'pizza');

      expect(optionLabels(compiled)).toEqual(['Not planned']);
      expect(compiled.textContent).toContain('No meals match.');
    });
  });

  describe('selecting a meal', () => {
    it('treats an unset mealId as nothing selected, so "not planned" does not emit', async () => {
      const { fixture, compiled, onMealIdChange } = await setupWithDefaults();
      openDropdown(fixture);

      optionButtons(compiled)[0].click();
      fixture.detectChanges();

      expect(onMealIdChange).not.toHaveBeenCalled();
    });

    it('emits the id of the clicked meal', async () => {
      const { fixture, onMealIdChange } = await setup({ mealId: '' });

      openDropdown(fixture);
      clickOption(fixture, 'Tacos');

      expect(onMealIdChange).toHaveBeenCalledExactlyOnceWith('meal-2');
    });

    it('closes the dropdown after selecting a meal', async () => {
      const { fixture, compiled } = await setup({ mealId: '' });

      openDropdown(fixture);
      clickOption(fixture, 'Tacos');

      expect(compiled.querySelector('ul')).toBeFalsy();
    });

    it('emits an empty string when choosing "not planned"', async () => {
      const { fixture, onMealIdChange } = await setup({ mealId: 'meal-1' });

      openDropdown(fixture);
      clickOption(fixture, 'Not planned');

      expect(onMealIdChange).toHaveBeenCalledExactlyOnceWith('');
    });

    it('does not emit when re-selecting the already-selected meal', async () => {
      const { fixture, onMealIdChange } = await setup({ mealId: 'meal-2' });

      openDropdown(fixture);
      clickOption(fixture, 'Tacos');

      expect(onMealIdChange).not.toHaveBeenCalled();
    });

    it('does not emit when choosing "not planned" while already unselected', async () => {
      const { fixture, onMealIdChange } = await setup({ mealId: '' });

      openDropdown(fixture);
      clickOption(fixture, 'Not planned');

      expect(onMealIdChange).not.toHaveBeenCalled();
    });

    it('selects a meal that only appears after filtering', async () => {
      const { fixture, onMealIdChange } = await setup({ mealId: '' });

      openDropdown(fixture);
      typeQuery(fixture, 'soup');
      clickOption(fixture, 'Tomato Soup');

      expect(onMealIdChange).toHaveBeenCalledExactlyOnceWith('meal-3');
    });
  });

  describe('keyboard interaction', () => {
    it('Escape closes the dropdown without emitting', async () => {
      const { fixture, compiled, onMealIdChange } = await setup({ mealId: '' });

      openDropdown(fixture);
      pressKey(fixture, 'Escape');

      expect(compiled.querySelector('ul')).toBeFalsy();
      expect(onMealIdChange).not.toHaveBeenCalled();
    });

    it('Enter selects the first meal in the (unfiltered) list', async () => {
      const { fixture, onMealIdChange } = await setup({ mealId: '' });

      openDropdown(fixture);
      pressKey(fixture, 'Enter');

      expect(onMealIdChange).toHaveBeenCalledExactlyOnceWith('meal-1');
    });

    it('Enter selects the first filtered match, not the first meal in the full list', async () => {
      const { fixture, onMealIdChange } = await setup({ mealId: '' });

      openDropdown(fixture);
      // "o" excludes "Pancakes" (the first meal overall) but matches "Tacos" and "Tomato Soup", in
      // that list order -- so the first *filtered* match is Tacos, not Pancakes.
      typeQuery(fixture, 'o');
      pressKey(fixture, 'Enter');

      expect(onMealIdChange).toHaveBeenCalledExactlyOnceWith('meal-2');
    });

    it('Enter does nothing when the filter matches no meal', async () => {
      const { fixture, onMealIdChange } = await setup({ mealId: '' });

      openDropdown(fixture);
      typeQuery(fixture, 'pizza');
      pressKey(fixture, 'Enter');

      expect(onMealIdChange).not.toHaveBeenCalled();
    });

    it('Enter with the list open and a match prevents the form submission', async () => {
      const { fixture, compiled, onMealIdChange } = await setup({ mealId: '' });

      openDropdown(fixture);
      const event = pressKeyAndGetEvent(fixture, 'Enter');

      expect(event.defaultPrevented).toBe(true);
      expect(onMealIdChange).toHaveBeenCalledExactlyOnceWith('meal-1');
      expect(compiled.querySelector('ul')).toBeFalsy();
    });

    it('Enter with the list open and a filtered match prevents the form submission', async () => {
      const { fixture, onMealIdChange } = await setup({ mealId: '' });

      openDropdown(fixture);
      typeQuery(fixture, 'o');
      const event = pressKeyAndGetEvent(fixture, 'Enter');

      expect(event.defaultPrevented).toBe(true);
      expect(onMealIdChange).toHaveBeenCalledExactlyOnceWith('meal-2');
    });

    it('Enter with the list open and no match prevents the form submission and keeps the selection', async () => {
      const { fixture, onMealIdChange } = await setup({ mealId: 'meal-2' });

      openDropdown(fixture);
      typeQuery(fixture, 'pizza');
      const event = pressKeyAndGetEvent(fixture, 'Enter');

      expect(event.defaultPrevented).toBe(true);
      expect(onMealIdChange).not.toHaveBeenCalled();
    });

    it('Enter with the list closed does not prevent the default', async () => {
      const { fixture } = await setup({ mealId: 'meal-2' });

      const event = pressKeyAndGetEvent(fixture, 'Enter');

      expect(event.defaultPrevented).toBe(false);
    });

    it('Enter after Escape closed the list does not prevent the default', async () => {
      const { fixture } = await setup({ mealId: 'meal-2' });
      openDropdown(fixture);
      typeQuery(fixture, 'pizza');

      pressKey(fixture, 'Escape');
      const event = pressKeyAndGetEvent(fixture, 'Enter');

      expect(event.defaultPrevented).toBe(false);
    });

    it('does nothing on Enter when the picker was never opened', async () => {
      // meal-2 differs from the first meal, so a stray selection of the first meal would emit.
      const { fixture, onMealIdChange } = await setup({ mealId: 'meal-2' });

      pressKey(fixture, 'Enter');

      expect(onMealIdChange).not.toHaveBeenCalled();
    });

    it('does nothing on Enter after Escape closed a filtered list', async () => {
      const { fixture, onMealIdChange } = await setup({ mealId: 'meal-2' });
      openDropdown(fixture);
      typeQuery(fixture, 'pizza');

      pressKey(fixture, 'Escape');
      pressKey(fixture, 'Enter');

      expect(onMealIdChange).not.toHaveBeenCalled();
    });

    it('typing in a closed picker reopens the list and Enter picks the first match', async () => {
      const { fixture, compiled, onMealIdChange } = await setup({ mealId: '' });

      typeQuery(fixture, 'o'); // `typeQuery` dispatches only `input`, so the picker starts closed
      expect(optionLabels(compiled)).toEqual(['Not planned', '🌮 Tacos', '🍅 Tomato Soup']);
      pressKey(fixture, 'Enter');

      expect(onMealIdChange).toHaveBeenCalledExactlyOnceWith('meal-2');
    });

    it('does nothing on Enter after a selection closed the list', async () => {
      const { fixture, onMealIdChange } = await setup({ mealId: '' });
      openDropdown(fixture);
      clickOption(fixture, 'Tacos');

      pressKey(fixture, 'Enter');

      expect(onMealIdChange).toHaveBeenCalledTimes(1);
      expect(onMealIdChange).toHaveBeenCalledWith('meal-2');
    });

    it('keeps the shown value unchanged on Enter on a closed picker', async () => {
      const { fixture, compiled, onMealIdChange } = await setup({ mealId: 'meal-2' });

      pressKey(fixture, 'Enter');

      expect(textInput(compiled).value).toBe('🌮 Tacos');
      expect(onMealIdChange).not.toHaveBeenCalled();
    });
  });

  describe('typing in a closed picker', () => {
    const selectionLabel = '🥞 Pancakes';

    function reselect(fixture: ComponentFixture<MealPicker>, mealId: string): void {
      // The parent feeds the emitted id back in, which is what makes the closed field show it.
      fixture.componentRef.setInput('mealId', mealId);
      fixture.detectChanges();
    }

    it('reopens the list with the single typed character as the query', async () => {
      const { fixture, compiled } = await setup({ mealId: '' });

      typeQuery(fixture, 'k');

      expect(optionLabels(compiled)).toEqual(['Not planned', '🥞 Pancakes']);
      expect(textInput(compiled).value).toBe('k');
    });

    it('does nothing on Enter without typing after Escape', async () => {
      const { fixture, onMealIdChange } = await setup({ mealId: 'meal-2' });
      openDropdown(fixture);
      pressKey(fixture, 'Escape');

      pressKey(fixture, 'Enter');

      expect(onMealIdChange).not.toHaveBeenCalled();
    });

    it('does nothing on Enter without typing after a pick with Enter', async () => {
      const { fixture, onMealIdChange } = await setup({ mealId: '' });
      openDropdown(fixture);
      pressKey(fixture, 'Enter');

      pressKey(fixture, 'Enter');

      expect(onMealIdChange).toHaveBeenCalledTimes(1);
    });

    it('reopens when typing after a pick with Enter', async () => {
      const { fixture, compiled } = await setup({ mealId: '' });
      openDropdown(fixture);
      pressKey(fixture, 'Enter');
      expect(compiled.querySelector('ul')).toBeFalsy();

      typeQuery(fixture, 'o');

      expect(optionLabels(compiled)).toEqual(['Not planned', '🌮 Tacos', '🍅 Tomato Soup']);
    });

    it('reopens when typing after Escape', async () => {
      const { fixture, compiled } = await setup({ mealId: '' });
      openDropdown(fixture);
      pressKey(fixture, 'Escape');
      expect(compiled.querySelector('ul')).toBeFalsy();

      typeQuery(fixture, 'o');

      expect(optionLabels(compiled)).toEqual(['Not planned', '🌮 Tacos', '🍅 Tomato Soup']);
    });

    it('stays closed when the picker is disabled', async () => {
      const { fixture, compiled } = await setup({ disabled: true });

      typeQuery(fixture, 'o');

      expect(compiled.querySelector('ul')).toBeFalsy();
    });

    it('does not reposition or reset an open picker while typing', async () => {
      const { fixture, compiled } = await setup();
      const rect = vi
        .spyOn(compiled, 'getBoundingClientRect')
        .mockReturnValue(DOMRect.fromRect({ x: 40, y: 100, width: 160, height: 32 }));
      openDropdown(fixture);
      typeQuery(fixture, 't');
      const firstTop = compiled.querySelector('ul')!.style.top;

      rect.mockReturnValue(DOMRect.fromRect({ x: 40, y: 300, width: 160, height: 32 }));
      typeQuery(fixture, 'ta');

      expect(textInput(compiled).value).toBe('ta');
      expect(optionLabels(compiled)).toEqual(['Not planned', '🌮 Tacos']);
      expect(compiled.querySelector('ul')!.style.top).toBe(firstTop);
      expect(rect).toHaveBeenCalledTimes(1);
    });

    describe('with a meal selected', () => {
      it('treats text typed after the label as the query alone', async () => {
        const { fixture, compiled } = await setup({ mealId: 'meal-1' });

        appendToQuery(fixture, 'k');

        expect(optionLabels(compiled)).toEqual(['Not planned', '🥞 Pancakes']);
        expect(textInput(compiled).value).toBe('k');
      });

      it('picks the first match on Enter', async () => {
        const { fixture, onMealIdChange } = await setup({ mealId: 'meal-2' });

        appendToQuery(fixture, 'k');
        pressKey(fixture, 'Enter');

        expect(onMealIdChange).toHaveBeenCalledExactlyOnceWith('meal-1');
      });

      it('treats text typed after the label as the query alone after a pick with Enter', async () => {
        const { fixture, compiled, onMealIdChange } = await setup({ mealId: '' });
        openDropdown(fixture);
        typeQuery(fixture, 'o');
        pressKey(fixture, 'Enter');
        reselect(fixture, onMealIdChange.mock.calls[0][0]);
        expect(textInput(compiled).value).toBe('🌮 Tacos');

        appendToQuery(fixture, 't');

        expect(optionLabels(compiled)).toEqual(['Not planned', '🌮 Tacos', '🍅 Tomato Soup']);
        expect(textInput(compiled).value).toBe('t');
      });

      it('treats text typed after the label as the query alone after Escape', async () => {
        const { fixture, compiled } = await setup({ mealId: 'meal-2' });
        openDropdown(fixture);
        pressKey(fixture, 'Escape');
        expect(textInput(compiled).value).toBe('🌮 Tacos');

        appendToQuery(fixture, 't');

        expect(optionLabels(compiled)).toEqual(['Not planned', '🌮 Tacos', '🍅 Tomato Soup']);
        expect(textInput(compiled).value).toBe('t');
      });

      it('lists every meal when the whole selection text is deleted', async () => {
        const { fixture, compiled } = await setup({ mealId: 'meal-1' });

        typeQuery(fixture, '');

        expect(optionLabels(compiled)).toEqual([
          'Not planned',
          '🥞 Pancakes',
          '🌮 Tacos',
          '🍅 Tomato Soup',
        ]);
      });

      it('searches the name without the icon when one character is deleted from the label', async () => {
        const { fixture, compiled, onMealIdChange } = await setup({ mealId: 'meal-1' });

        typeQuery(fixture, selectionLabel.slice(0, -1));

        expect(optionLabels(compiled)).toEqual(['Not planned', '🥞 Pancakes']);
        expect(textInput(compiled).value).toBe('Pancake');

        pressKey(fixture, 'Enter');

        expect(onMealIdChange).not.toHaveBeenCalled();
      });

      it('searches the name without the icon when a character is inserted inside the label', async () => {
        const { fixture, compiled, onMealIdChange } = await setup({ mealId: 'meal-1' });

        typeQuery(fixture, '🥞 Panxcakes');

        expect(optionLabels(compiled)).toEqual(['Not planned']);
        expect(compiled.textContent).toContain('No meals match.');
        expect(textInput(compiled).value).toBe('Panxcakes');

        pressKey(fixture, 'Enter');

        expect(onMealIdChange).not.toHaveBeenCalled();
      });
    });
  });

  describe('Escape from inside the list', () => {
    it('closes the dropdown and hands focus back to the input without reopening it', async () => {
      const { fixture, compiled, onMealIdChange } = await setup({ mealId: '' });

      openDropdown(fixture);
      const option = findMealOption(compiled, 'Tacos');
      option.focus();
      option.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();

      expect(compiled.querySelector('ul')).toBeFalsy();
      expect(document.activeElement).toBe(textInput(compiled));
      expect(onMealIdChange).not.toHaveBeenCalled();
    });

    it('does not move focus to the input when Escape is pressed with focus outside the list', async () => {
      const { fixture, compiled } = await setup({ mealId: '' });
      const focus = vi.spyOn(textInput(compiled), 'focus');

      openDropdown(fixture); // a synthetic focus event: opens the dropdown, but the input is not focused
      expect(document.activeElement).not.toBe(textInput(compiled));

      pressKey(fixture, 'Escape');

      expect(compiled.querySelector('ul')).toBeFalsy();
      expect(focus).not.toHaveBeenCalled();
    });

    it('leaves focus alone on Escape while the dropdown is closed', async () => {
      const { fixture, compiled } = await setup({ mealId: '' });

      pressKey(fixture, 'Escape');

      expect(compiled.querySelector('ul')).toBeFalsy();
      expect(document.activeElement).not.toBe(textInput(compiled));
    });
  });

  describe('clicking outside', () => {
    it('hides the pointer-only backdrop from assistive tech', async () => {
      const { fixture, compiled } = await setup({ mealId: '' });

      openDropdown(fixture);

      expect(compiled.querySelector('.fixed.inset-0')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('stays open when clicking inside the list but not on an option', async () => {
      const { fixture, compiled } = await setup({ mealId: '' });

      openDropdown(fixture);
      compiled.querySelector<HTMLElement>('ul')!.click();
      fixture.detectChanges();

      expect(compiled.querySelector('ul')).toBeTruthy();
    });

    it('closes the dropdown when clicking the backdrop overlay', async () => {
      const { fixture, compiled } = await setup({ mealId: '' });

      openDropdown(fixture);
      const backdrop = compiled.querySelector('.fixed.inset-0') as HTMLElement;
      expect(backdrop).toBeTruthy();

      backdrop.click();
      fixture.detectChanges();

      expect(compiled.querySelector('ul')).toBeFalsy();
    });
  });

  describe('eating out', () => {
    const restaurant = meal({
      id: 'meal-out',
      name: 'Restaurant',
      icon: '🍽️',
      eatingOut: 'Restaurant',
    });

    it('lists eating-out meals under their own heading, after the home meals', async () => {
      const { fixture, compiled } = await setup({ meals: [restaurant, pancakes, tacos] });
      openDropdown(fixture);

      const items = Array.from(compiled.querySelectorAll('ul li')).map((li) =>
        li.textContent?.trim(),
      );
      expect(items).toEqual([
        'Not planned',
        '🥞 Pancakes',
        '🌮 Tacos',
        'Eating out',
        '🍽️ Restaurant',
      ]);
      expect(compiled.textContent).not.toContain('Mark a meal as eating out');
    });

    it('picks the first home meal on Enter before an eating-out match', async () => {
      const { fixture, onMealIdChange } = await setup({
        meals: [
          meal({ id: 'meal-out', name: 'Ramen bar', eatingOut: 'Restaurant' }),
          meal({ id: 'home', name: 'Ramen' }),
        ],
      });
      openDropdown(fixture);
      typeQuery(fixture, 'ram');
      pressKey(fixture, 'Enter');

      expect(onMealIdChange).toHaveBeenCalledWith('home');
    });

    it('explains how to add one when the family has no eating-out meals', async () => {
      const { fixture, compiled } = await setup();
      openDropdown(fixture);

      expect(compiled.textContent).toContain('Eating out');
      expect(compiled.textContent).toContain(
        'Mark a meal as eating out in the meal library to plan meals away from home.',
      );
    });

    it('keeps the add-one hint while the query is only whitespace', async () => {
      const { fixture, compiled } = await setup();
      openDropdown(fixture);
      typeQuery(fixture, '   ');

      expect(compiled.textContent).toContain(
        'Mark a meal as eating out in the meal library to plan meals away from home.',
      );
    });

    it('leaves the empty group out while searching', async () => {
      const { fixture, compiled } = await setup();
      openDropdown(fixture);
      typeQuery(fixture, 'pan');

      expect(compiled.textContent).not.toContain('Eating out');
    });

    it('labels and styles the input when the slot holds an eating-out meal', async () => {
      const { fixture, compiled } = await setup({ meals: [restaurant], mealId: restaurant.id });
      expect(compiled.textContent).not.toContain('Eating out');

      fixture.componentRef.setInput('eatingOut', true);
      fixture.detectChanges();

      expect(compiled.textContent).toContain('Eating out');
      expect(textInput(compiled).classList).toContain('border-dashed');
    });
  });

  describe('Mealie recipes', () => {
    const lasagne = meal({
      id: 'meal-4',
      name: 'Lasagne',
      recipe: { recipeId: 'recipe-1', slug: 'lasagne', name: 'Grandma’s lasagne' },
    });

    it('marks meals linked to a Mealie recipe with a chip', async () => {
      const { fixture, compiled } = await setup({ meals: [pancakes, lasagne], showRecipes: true });

      openDropdown(fixture);

      const chip = findMealOption(compiled, 'Lasagne').querySelector('span[title]');
      expect(chip?.textContent?.trim()).toBe('Mealie');
      expect(chip?.getAttribute('title')).toBe('Grandma’s lasagne');
      expect(findMealOption(compiled, 'Pancakes').textContent).not.toContain('Mealie');
    });

    it('leaves the chip out while Mealie is not connected', async () => {
      const { fixture, compiled } = await setup({ meals: [lasagne] });

      openDropdown(fixture);

      expect(findMealOption(compiled, 'Lasagne').textContent).not.toContain('Mealie');
    });

    it('leaves the chip out when showRecipes is not set', async () => {
      const { fixture, compiled } = await setupWithDefaults([lasagne]);

      openDropdown(fixture);

      expect(findMealOption(compiled, 'Lasagne').textContent).not.toContain('Mealie');
    });
  });
});

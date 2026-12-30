import type { ComponentFixture } from '@angular/core/testing';
import { describe, expect, it, type Mock, vi } from 'vitest';

// The specs every SearchPicker (meal picker, task picker) must pass. They run through the real
// templates, so a picker whose template forgets a binding (e.g. (beforeinput)) fails here. Each
// picker spec calls describeSearchPicker() with a function that builds its own component.
export interface PickerItem {
  id: string;
  name: string;
  icon: string;
}

export interface PickerHarness {
  fixture: ComponentFixture<unknown>;
  // Called with the id the picker emits.
  emitted: Mock;
}

export type CreatePicker = (items: PickerItem[], selectedId: string) => Promise<PickerHarness>;

const apple: PickerItem = { id: 'apple', name: 'Apple pie', icon: '🍎' };
const pancakes: PickerItem = { id: 'pancakes', name: 'Pancakes', icon: '🥞' };
const taco: PickerItem = { id: 'taco', name: 'Taco', icon: '' };
const tacoSoup: PickerItem = { id: 'taco-soup', name: 'Taco Soup', icon: '' };
// A joined emoji: five UTF-16 units but one symbol, so a length / code point mix-up shows.
const chef: PickerItem = { id: 'chef', name: 'Chef salad', icon: '👩‍🍳' };

// The selected item is never the first one: choosing the item that is already selected emits
// nothing, so a spec on "Enter picks the first entry" would see no emit for the wrong reason.
const library = [apple, pancakes, chef];
const tacos = [apple, taco, tacoSoup];

export function input(harness: PickerHarness): HTMLInputElement {
  return (harness.fixture.nativeElement as HTMLElement).querySelector('input')!;
}

function detect(harness: PickerHarness): void {
  harness.fixture.detectChanges();
}

function fire(harness: PickerHarness, event: Event): void {
  input(harness).dispatchEvent(event);
  detect(harness);
}

function isOpen(harness: PickerHarness): boolean {
  return !!(harness.fixture.nativeElement as HTMLElement).querySelector('ul');
}

// The names the open list offers, in order (the "none" option and the item summaries left out).
function listed(harness: PickerHarness, items: PickerItem[]): string[] {
  const buttons = Array.from(
    (harness.fixture.nativeElement as HTMLElement).querySelectorAll('ul li button'),
  ).slice(1);

  return buttons.map((button) => {
    const text = button.textContent ?? '';
    const names = items.map((item) => item.name).filter((name) => text.includes(name));
    return names.sort((a, b) => b.length - a.length)[0];
  });
}

function press(harness: PickerHarness, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  fire(harness, event);
  return event;
}

// A click or Tab into the field: a real focus, which opens the list.
function focusField(harness: PickerHarness): void {
  input(harness).focus();
  detect(harness);
}

function type(harness: PickerHarness, value: string): void {
  input(harness).value = value;
  fire(harness, new Event('input'));
}

// An edit as the browser reports it: beforeinput fires with the selection that is about to be
// replaced, then the value changes, then input fires.
function edit(harness: PickerHarness, start: number, end: number, value: string): void {
  const field = input(harness);
  field.setSelectionRange(start, end);
  fire(harness, new Event('beforeinput'));
  field.value = value;
  fire(harness, new Event('input'));
}

// Typing or pasting over the text that Escape or Enter left selected.
export function selectAllAndType(harness: PickerHarness, text: string): void {
  const field = input(harness);
  field.focus();
  field.select();
  fire(harness, new Event('beforeinput'));
  field.value = text;
  fire(harness, new Event('input'));
}

// Opens the picker with a click and closes it with Escape, which leaves the field focused.
async function closedWithFocus(
  create: CreatePicker,
  items: PickerItem[],
  selectedId: string,
): Promise<PickerHarness> {
  const harness = await create(items, selectedId);
  focusField(harness);
  press(harness, 'Escape');
  return harness;
}

function isSelected(harness: PickerHarness): boolean {
  const field = input(harness);
  return field.selectionStart === 0 && field.selectionEnd === field.value.length;
}

export function describeSearchPicker(create: CreatePicker): void {
  describe('select on close', () => {
    it('selects the text of the field after Escape', async () => {
      const harness = await closedWithFocus(create, library, 'pancakes');

      expect(isOpen(harness)).toBe(false);
      expect(input(harness).value).toBe('🥞 Pancakes');
      expect(isSelected(harness)).toBe(true);
    });

    it('selects the text of the field after Enter', async () => {
      const harness = await create(library, 'pancakes');
      focusField(harness);

      press(harness, 'Enter');

      expect(harness.emitted).toHaveBeenCalledExactlyOnceWith('apple');
      expect(isOpen(harness)).toBe(false);
      expect(input(harness).value).toBe('🥞 Pancakes');
      expect(isSelected(harness)).toBe(true);
    });

    it('selects the text after Escape from an option and does not reopen the list', async () => {
      const harness = await create(library, 'pancakes');
      focusField(harness);
      const option = (harness.fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        'ul li button',
      )[2];
      option.focus();

      option.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      detect(harness);

      expect(isOpen(harness)).toBe(false);
      expect(document.activeElement).toBe(input(harness));
      expect(isSelected(harness)).toBe(true);
    });

    it('selects nothing when an option is clicked, as the focus has moved away', async () => {
      const harness = await create(library, 'pancakes');
      focusField(harness);
      input(harness).blur();

      (harness.fixture.nativeElement as HTMLElement)
        .querySelectorAll<HTMLElement>('ul li button')[1]
        .click();
      detect(harness);

      expect(isOpen(harness)).toBe(false);
      expect(input(harness).selectionStart).toBe(input(harness).selectionEnd);
    });

    it('selects nothing when the backdrop is clicked, as the focus has moved away', async () => {
      const harness = await create(library, 'pancakes');
      focusField(harness);
      input(harness).blur();

      (harness.fixture.nativeElement as HTMLElement)
        .querySelector<HTMLElement>('div.fixed')!
        .click();
      detect(harness);

      expect(isOpen(harness)).toBe(false);
      expect(input(harness).selectionStart).toBe(input(harness).selectionEnd);
    });

    it('does not select again on Escape in a closed picker', async () => {
      const harness = await closedWithFocus(create, library, 'pancakes');
      input(harness).setSelectionRange(3, 3);

      press(harness, 'Escape');

      expect(input(harness).selectionStart).toBe(3);
      expect(input(harness).selectionEnd).toBe(3);
    });
  });

  describe('editing the label of a closed picker', () => {
    it('searches the name without the icon when a character is deleted', async () => {
      const harness = await closedWithFocus(create, library, 'pancakes');

      edit(harness, 11, 11, '🥞 Pancake');

      expect(isOpen(harness)).toBe(true);
      expect(input(harness).value).toBe('Pancake');
      expect(listed(harness, library)).toEqual(['Pancakes']);
    });

    it('searches the whole pasted text when the label is replaced', async () => {
      const harness = await closedWithFocus(create, tacos, 'taco');

      selectAllAndType(harness, 'Taco Soup');

      expect(input(harness).value).toBe('Taco Soup');
      expect(listed(harness, tacos)).toEqual(['Taco Soup']);

      press(harness, 'Enter');

      expect(harness.emitted).toHaveBeenCalledExactlyOnceWith('taco-soup');
    });

    // The label is "🥞 Pancakes" (icon of two units, a space, the name: 11 units, the name part
    // starts at 3) or "👩‍🍳 Chef salad" (icon of five units, a space, the name: 16 units, the name
    // part starts at 6). Pasting "<name> more" over the selection searches all of it when the
    // selection reaches the end and starts at or before the name, and only "more" otherwise.
    it.each([
      ['starts at 0', pancakes, 0, 11, 'Pancakes more', 'Pancakes more'],
      ['starts just after the icon', pancakes, 2, 11, 'Pancakes more', 'Pancakes more'],
      ['starts where the name does', pancakes, 3, 11, 'Pancakes more', 'Pancakes more'],
      ['starts inside the name', pancakes, 4, 11, 'Pancakes more', ' more'],
      ['ends before the end', pancakes, 0, 10, 'Pancakes more', ' more'],
      ['is empty at the end', pancakes, 11, 11, '🥞 Pancakes more', ' more'],
      ['starts at 0 (joined emoji)', chef, 0, 16, 'Chef salad more', 'Chef salad more'],
      [
        'starts just after the icon (joined emoji)',
        chef,
        5,
        16,
        'Chef salad more',
        'Chef salad more',
      ],
      [
        'starts where the name does (joined emoji)',
        chef,
        6,
        16,
        'Chef salad more',
        'Chef salad more',
      ],
      ['starts inside the name (joined emoji)', chef, 7, 16, 'Chef salad more', ' more'],
      ['ends before the end (joined emoji)', chef, 0, 15, 'Chef salad more', ' more'],
    ])('a selection that %s', async (_name, item, start, end, pasted, expected) => {
      const harness = await closedWithFocus(create, [apple, item], item.id);

      edit(harness, start, end, pasted);

      expect(input(harness).value).toBe(expected);
    });

    // The browser leaves the caret where the edit happened. Taking the icon off the front of the text
    // must move it along, or the next key press would edit the end of the name.
    it('keeps the caret where the name was edited', async () => {
      const harness = await closedWithFocus(create, library, 'pancakes');
      const field = input(harness);
      field.setSelectionRange(6, 6);
      field.dispatchEvent(new Event('beforeinput'));

      // Backspace after "🥞 Pan".
      field.value = '🥞 Pacakes';
      field.setSelectionRange(5, 5);
      fire(harness, new Event('input'));

      expect(field.value).toBe('Pacakes');
      expect([field.selectionStart, field.selectionEnd]).toEqual([2, 2]);
    });

    // The browser keeps the caret where the user typed. Only an edit that rewrites the field (the
    // icon taken off the front of a closed picker) has to move it, so an open list leaves it alone.
    it('leaves the caret alone when the list is open', async () => {
      const harness = await create(library, 'pancakes');
      focusField(harness);
      const spy = vi.spyOn(input(harness), 'setSelectionRange');

      try {
        type(harness, 'pan');

        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
    });

    it('moves the caret when the closed picker rewrites the field', async () => {
      const harness = await closedWithFocus(create, library, 'pancakes');
      const spy = vi.spyOn(input(harness), 'setSelectionRange');

      try {
        type(harness, '🥞 Pancakesk');

        expect(spy).toHaveBeenCalledOnce();
      } finally {
        spy.mockRestore();
      }
    });

    // The search text is not visible once the list is closed (the field shows the label), so only
    // the signal itself shows that closing drops it. Reading it keeps a stale query from being
    // the first thing a later reader of it would see.
    it('drops the search text when the list closes', async () => {
      const harness = await create(library, 'pancakes');
      const picker = harness.fixture.componentInstance as { query: () => string };
      focusField(harness);
      type(harness, 'pan');
      expect(picker.query()).toBe('pan');

      press(harness, 'Escape');

      expect(picker.query()).toBe('');
    });

    it('puts the caret at the start when the edit was inside the removed icon', async () => {
      const harness = await closedWithFocus(create, [apple, chef], 'chef');
      const field = input(harness);

      field.value = `${chef.icon}xChef salad`;
      field.setSelectionRange(2, 2);
      fire(harness, new Event('input'));

      expect(field.value).toBe('xChef salad');
      expect([field.selectionStart, field.selectionEnd]).toEqual([0, 0]);
    });

    it('treats the first plain edit after a cancelled beforeinput as typed after the label', async () => {
      const harness = await closedWithFocus(create, library, 'pancakes');
      // beforeinput with everything selected, but the edit is cancelled: no input event follows.
      input(harness).select();
      fire(harness, new Event('beforeinput'));
      // The list is opened again by a click on the focused field, and closed.
      fire(harness, new Event('focus'));
      press(harness, 'Escape');

      type(harness, '🥞 Pancakesk');

      expect(input(harness).value).toBe('k');
    });

    it('forgets the selection after an edit while the list is open', async () => {
      const harness = await closedWithFocus(create, library, 'pancakes');
      focusField(harness);
      edit(harness, 0, 0, 'pan');
      // This beforeinput selected everything and its edit went through while the list was open.
      input(harness).setSelectionRange(0, 3);
      fire(harness, new Event('beforeinput'));
      input(harness).value = 'p';
      fire(harness, new Event('input'));
      press(harness, 'Escape');

      type(harness, '🥞 Pancakesk');

      expect(input(harness).value).toBe('k');
    });

    it('uses an open list as it is and keeps the typed text', async () => {
      const harness = await create(library, 'pancakes');
      focusField(harness);

      edit(harness, 0, 0, 'pan');

      expect(input(harness).value).toBe('pan');
      expect(listed(harness, library)).toEqual(['Pancakes']);
    });
  });

  describe('Enter after emptying the field', () => {
    it('picks nothing and keeps the list open after select all, Delete and Enter', async () => {
      const harness = await closedWithFocus(create, library, 'pancakes');

      selectAllAndType(harness, '');
      expect(isOpen(harness)).toBe(true);
      expect(listed(harness, library)).toEqual(['Apple pie', 'Pancakes', 'Chef salad']);

      const enter = press(harness, 'Enter');

      expect(harness.emitted).not.toHaveBeenCalled();
      expect(enter.defaultPrevented).toBe(true);
      expect(isOpen(harness)).toBe(true);
    });

    it.each([['an empty'], ['a whitespace-only']])(
      'picks nothing when the search is made %s by editing the open list',
      async (kind) => {
        const harness = await create(library, 'pancakes');
        focusField(harness);
        expect(listed(harness, library)).toEqual(['Apple pie', 'Pancakes', 'Chef salad']);

        type(harness, 'pan');
        type(harness, kind === 'an empty' ? '' : '  ');
        const enter = press(harness, 'Enter');

        expect(harness.emitted).not.toHaveBeenCalled();
        expect(enter.defaultPrevented).toBe(true);
        expect(isOpen(harness)).toBe(true);
      },
    );

    it('picks the first entry when the list was opened by a click after the edit', async () => {
      const harness = await closedWithFocus(create, library, 'pancakes');
      selectAllAndType(harness, '');
      press(harness, 'Escape');

      fire(harness, new Event('focus'));
      press(harness, 'Enter');

      expect(harness.emitted).toHaveBeenCalledExactlyOnceWith('apple');
    });

    it('picks the first entry on Enter right after a click on a closed picker', async () => {
      const harness = await closedWithFocus(create, library, 'pancakes');

      // A click on the field that already has the focus opens the list again.
      fire(harness, new Event('focus'));
      press(harness, 'Enter');

      expect(harness.emitted).toHaveBeenCalledExactlyOnceWith('apple');
    });
  });

  describe('composing text with an input method', () => {
    it('shows each step of the composition and loses or repeats no letter', async () => {
      const harness = await closedWithFocus(create, library, 'pancakes');
      const field = input(harness);

      field.select();
      fire(harness, new Event('compositionstart'));
      fire(harness, new Event('beforeinput'));
      field.value = 'p';
      fire(harness, new Event('input'));

      expect(field.value).toBe('p');
      expect(listed(harness, library)).toEqual(['Apple pie', 'Pancakes']);

      field.setSelectionRange(1, 1);
      fire(harness, new Event('beforeinput'));
      field.value = 'pa';
      fire(harness, new Event('input'));

      expect(field.value).toBe('pa');
      expect(listed(harness, library)).toEqual(['Pancakes']);

      field.setSelectionRange(2, 2);
      fire(harness, new Event('beforeinput'));
      field.value = 'pan';
      fire(harness, new Event('input'));
      fire(harness, new Event('compositionend'));

      expect(field.value).toBe('pan');
      expect(listed(harness, library)).toEqual(['Pancakes']);
      expect(harness.emitted).not.toHaveBeenCalled();
    });
  });
}

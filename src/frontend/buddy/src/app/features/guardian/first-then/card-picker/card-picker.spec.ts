import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { FirstThenCard } from '../../../../core/first-then.service';
import { FirstThenCardPicker } from './card-picker';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < 3; round++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  fixture.detectChanges();
}

// Fixed cards around "Homework" / "📚".
const EXACT: FirstThenCard = { title: 'Homework', icon: '📚' };
const SAME_TITLE_OTHER_ICON: FirstThenCard = { title: 'Homework', icon: '✏️' };
const SAME_ICON_OTHER_TITLE: FirstThenCard = { title: 'Reading', icon: '📚' };
const DIFFERENT: FirstThenCard = { title: 'Shower', icon: '🚿' };

interface Inputs {
  title?: string;
  icon?: string;
  cards?: FirstThenCard[];
}

describe('FirstThenCardPicker', () => {
  async function setup(inputs: Inputs = {}) {
    await TestBed.configureTestingModule({ imports: [FirstThenCardPicker] }).compileComponents();

    const fixture = TestBed.createComponent(FirstThenCardPicker);
    fixture.componentRef.setInput('card', 'First');
    fixture.componentRef.setInput('hint', 'Do this first');
    fixture.componentRef.setInput('idPrefix', 'first');
    fixture.componentRef.setInput('suggestions', [
      { labelKey: 'firstThen.guardian.recent', cards: inputs.cards ?? [] },
    ]);
    // Only set when given, so the unbound defaults stay observable.
    if (inputs.title !== undefined) fixture.componentRef.setInput('title', inputs.title);
    if (inputs.icon !== undefined) fixture.componentRef.setInput('icon', inputs.icon);
    await settle(fixture);

    return {
      fixture,
      picker: fixture.componentInstance,
      compiled: fixture.nativeElement as HTMLElement,
    };
  }

  function chip(compiled: HTMLElement, text: string): HTMLButtonElement {
    const found = [...compiled.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find(
      (b) => b.textContent?.includes(text),
    );
    expect(found, `chip "${text}"`).toBeDefined();
    return found!;
  }

  function pressed(compiled: HTMLElement, text: string): string | null {
    return chip(compiled, text).getAttribute('aria-pressed');
  }

  it('starts with an empty title and icon when nothing is bound', async () => {
    const { picker } = await setup({ cards: [EXACT] });

    expect(picker.title()).toBe('');
    expect(picker.icon()).toBe('');
  });

  it('marks a chip pressed only when both title and icon match', async () => {
    const { compiled } = await setup({
      title: 'Homework',
      icon: '📚',
      cards: [EXACT, DIFFERENT],
    });

    expect(pressed(compiled, 'Homework')).toBe('true');
    expect(pressed(compiled, 'Shower')).toBe('false');
  });

  it('does not press a chip with the same title but another icon', async () => {
    const { compiled } = await setup({
      title: 'Homework',
      icon: '📚',
      cards: [SAME_TITLE_OTHER_ICON],
    });

    expect(pressed(compiled, 'Homework')).toBe('false');
  });

  it('does not press a chip with the same icon but another title', async () => {
    const { compiled } = await setup({
      title: 'Homework',
      icon: '📚',
      cards: [SAME_ICON_OTHER_TITLE],
    });

    expect(pressed(compiled, 'Reading')).toBe('false');
  });

  it('fills title and icon from a clicked chip and presses only that chip', async () => {
    const { fixture, picker, compiled } = await setup({
      cards: [EXACT, SAME_ICON_OTHER_TITLE, DIFFERENT],
    });

    chip(compiled, 'Shower').click();
    await settle(fixture);

    expect(picker.title()).toBe('Shower');
    expect(picker.icon()).toBe('🚿');
    expect(pressed(compiled, 'Shower')).toBe('true');
    expect(pressed(compiled, 'Homework')).toBe('false');
    expect(pressed(compiled, 'Reading')).toBe('false');
  });
});

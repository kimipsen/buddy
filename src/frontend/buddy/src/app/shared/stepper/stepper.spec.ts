import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { Stepper } from './stepper';

describe('Stepper', () => {
  interface Setup {
    compiled: HTMLElement;
    fixture: ComponentFixture<Stepper>;
    fieldset: HTMLFieldSetElement;
    decrementButton: HTMLButtonElement;
    incrementButton: HTMLButtonElement;
    input: HTMLInputElement;
    onValueChange: ReturnType<typeof vi.fn>;
  }

  async function setup(options: {
    value: number;
    min?: number;
    max?: number | null;
    step?: number;
    disabled?: boolean;
    ariaLabel?: string;
    decrementLabel?: string;
    incrementLabel?: string;
  }): Promise<Setup> {
    await TestBed.configureTestingModule({ imports: [Stepper] }).compileComponents();

    const fixture = TestBed.createComponent(Stepper);
    const onValueChange = vi.fn();
    fixture.componentInstance.valueChange.subscribe(onValueChange);

    fixture.componentRef.setInput('value', options.value);
    if (options.min !== undefined) {
      fixture.componentRef.setInput('min', options.min);
    }
    if (options.max !== undefined) {
      fixture.componentRef.setInput('max', options.max);
    }
    const optional = {
      step: options.step,
      disabled: options.disabled,
      ariaLabel: options.ariaLabel,
      decrementLabel: options.decrementLabel,
      incrementLabel: options.incrementLabel,
    };
    for (const [name, value] of Object.entries(optional)) {
      if (value !== undefined) {
        fixture.componentRef.setInput(name, value);
      }
    }
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const buttons = compiled.querySelectorAll('button');
    return {
      compiled,
      fixture,
      fieldset: compiled.querySelector('fieldset')!,
      decrementButton: buttons[0],
      incrementButton: buttons[1],
      input: compiled.querySelector('input')!,
      onValueChange,
    };
  }

  function typeInto(input: HTMLInputElement, text: string): void {
    input.value = text;
    input.dispatchEvent(new Event('input'));
  }

  it('reflects the value input in the numeric field', async () => {
    const { input } = await setup({ value: 5 });

    expect(input.value).toBe('5');
  });

  // jsdom has no pointer media, so this checks the classes: 32px with a mouse, 44px on touch.
  it('keeps the 32px buttons with a mouse and raises them to 44px on a touch screen', async () => {
    const { decrementButton, incrementButton } = await setup({ value: 5 });

    for (const button of [decrementButton, incrementButton]) {
      expect(button.classList).toContain('h-8');
      expect(button.classList).toContain('w-8');
      expect(button.classList).toContain('pointer-coarse:h-11');
      expect(button.classList).toContain('pointer-coarse:w-11');
    }
  });

  it('emits valueChange one step up when the increment button is clicked', async () => {
    const { incrementButton, onValueChange } = await setup({ value: 5 });

    incrementButton.click();

    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenLastCalledWith(6);
  });

  it('emits valueChange one step down when the decrement button is clicked', async () => {
    const { decrementButton, onValueChange } = await setup({ value: 5 });

    decrementButton.click();

    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenLastCalledWith(4);
  });

  it('disables the decrement button at the min bound', async () => {
    const { decrementButton, onValueChange } = await setup({ value: 1, min: 1 });

    expect(decrementButton.disabled).toBe(true);

    decrementButton.click();

    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('disables the increment button at the max bound', async () => {
    const { incrementButton, onValueChange } = await setup({ value: 10, max: 10 });

    expect(incrementButton.disabled).toBe(true);

    incrementButton.click();

    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('sets no aria-label by default on the fieldset, the input or either button', async () => {
    const { fieldset, input, decrementButton, incrementButton } = await setup({ value: 5 });

    for (const element of [fieldset, input, decrementButton, incrementButton]) {
      expect(element.getAttribute('aria-label')).toBeNull();
    }
  });

  it.each(['Minutes', 'Repeat every', 'Antal'])(
    'applies the provided labels (%s)',
    async (label) => {
      const { fieldset, input, decrementButton, incrementButton } = await setup({
        value: 5,
        ariaLabel: label,
        decrementLabel: `less ${label}`,
        incrementLabel: `more ${label}`,
      });

      expect(fieldset.getAttribute('aria-label')).toBe(label);
      expect(input.getAttribute('aria-label')).toBe(label);
      expect(decrementButton.getAttribute('aria-label')).toBe(`less ${label}`);
      expect(incrementButton.getAttribute('aria-label')).toBe(`more ${label}`);
    },
  );

  it.each([1, 5])(
    'enables decrement and emits min at value = min + step (step %i)',
    async (step) => {
      const { decrementButton, onValueChange } = await setup({ value: 10 + step, min: 10, step });

      expect(decrementButton.disabled).toBe(false);

      decrementButton.click();

      expect(onValueChange).toHaveBeenCalledTimes(1);
      expect(onValueChange).toHaveBeenLastCalledWith(10);
    },
  );

  it.each([1, 5])(
    'enables increment and emits max at value = max - step (step %i)',
    async (step) => {
      const { incrementButton, onValueChange } = await setup({ value: 20 - step, max: 20, step });

      expect(incrementButton.disabled).toBe(false);

      incrementButton.click();

      expect(onValueChange).toHaveBeenCalledTimes(1);
      expect(onValueChange).toHaveBeenLastCalledWith(20);
    },
  );

  it('emits a typed in-range value', async () => {
    const { input, onValueChange } = await setup({ value: 5, min: 1, max: 10 });

    typeInto(input, '8');

    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenLastCalledWith(8);
  });

  it('clamps a typed value above max to max', async () => {
    const { input, onValueChange } = await setup({ value: 5, min: 1, max: 10 });

    typeInto(input, '99');

    expect(onValueChange).toHaveBeenLastCalledWith(10);
  });

  it('clamps a typed value below min to min', async () => {
    const { input, onValueChange } = await setup({ value: 5, min: 3, max: 10 });

    typeInto(input, '-4');

    expect(onValueChange).toHaveBeenLastCalledWith(3);
  });

  it('does not emit when the field is cleared, but emits again when a value is typed', async () => {
    const { input, onValueChange } = await setup({ value: 5, min: 1, max: 10 });

    typeInto(input, '');

    expect(onValueChange).not.toHaveBeenCalled();

    typeInto(input, '7');

    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenLastCalledWith(7);
  });

  // The buttons are disabled in the DOM at the bounds, so the guards in decrement()/increment()
  // are only reachable by calling the handlers directly.
  describe('handler guards', () => {
    it('does not emit from decrement() at the min bound', async () => {
      const { fixture, onValueChange } = await setup({ value: 1, min: 1 });

      fixture.componentInstance['decrement']();

      expect(onValueChange).not.toHaveBeenCalled();
    });

    it('does not emit from increment() at the max bound', async () => {
      const { fixture, onValueChange } = await setup({ value: 10, max: 10 });

      fixture.componentInstance['increment']();

      expect(onValueChange).not.toHaveBeenCalled();
    });

    it('does not emit from decrement() or increment() when disabled inside the range', async () => {
      const { fixture, decrementButton, incrementButton, input, onValueChange } = await setup({
        value: 5,
        min: 1,
        max: 10,
        disabled: true,
      });

      expect(decrementButton.disabled).toBe(true);
      expect(incrementButton.disabled).toBe(true);
      expect(input.disabled).toBe(true);

      fixture.componentInstance['decrement']();
      fixture.componentInstance['increment']();

      expect(onValueChange).not.toHaveBeenCalled();
    });

    it('emits value - step from decrement() and value + step from increment() inside the range', async () => {
      const { fixture, onValueChange } = await setup({ value: 5, min: 1, max: 10, step: 2 });

      fixture.componentInstance['decrement']();
      fixture.componentInstance['increment']();

      expect(onValueChange).toHaveBeenNthCalledWith(1, 3);
      expect(onValueChange).toHaveBeenNthCalledWith(2, 7);
    });
  });
});

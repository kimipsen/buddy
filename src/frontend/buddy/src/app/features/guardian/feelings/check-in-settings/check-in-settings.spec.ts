import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { FeelingsService } from '../../../../core/feelings.service';
import { FeelingsCheckInSettings } from './check-in-settings';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < 2; round++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  fixture.detectChanges();
}

function button(el: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === text);
}

function removeButtons(el: HTMLElement): HTMLButtonElement[] {
  return Array.from(el.querySelectorAll('button')).filter(
    (b) => b.textContent?.trim() === 'Remove',
  );
}

// Clicks Save times and waits for the save to finish.
async function saveTimes(fixture: ComponentFixture<unknown>, el: HTMLElement): Promise<void> {
  button(el, 'Save times')!.click();
  await settle(fixture);
}

// The "Saved." notice is the only role="status" node in the component.
function hasSavedNotice(el: HTMLElement): boolean {
  const statuses = el.querySelectorAll('[role="status"]');
  return statuses.length === 1 && statuses[0].textContent?.trim() === 'Saved.';
}

describe('FeelingsCheckInSettings', () => {
  async function setup(promptTimes: string[] = ['07:30'], displayMode = 'FacesAndWords') {
    const feelings = {
      setPromptTimes: vi.fn(async (_: string, times: string[]) => times),
      setDisplayMode: vi.fn(async () => 'FacesOnly' as const),
    } satisfies Partial<FeelingsService>;

    await TestBed.configureTestingModule({
      imports: [FeelingsCheckInSettings],
      providers: [{ provide: FeelingsService, useValue: feelings }],
    }).compileComponents();

    const fixture = TestBed.createComponent(FeelingsCheckInSettings);
    fixture.componentRef.setInput('childId', 'child-1');
    fixture.componentRef.setInput('childName', 'Ida');
    fixture.componentRef.setInput('promptTimes', promptTimes);
    fixture.componentRef.setInput('displayMode', displayMode);
    await settle(fixture);
    return { fixture, feelings, el: fixture.nativeElement as HTMLElement };
  }

  it('adds a reminder time and saves them, up to four', async () => {
    const { fixture, feelings, el } = await setup();
    const saved: string[][] = [];
    fixture.componentInstance.promptTimesSaved.subscribe((t) => saved.push(t));

    button(el, '+ Add a time')!.click();
    await settle(fixture);
    // A blank row can't be saved.
    expect(button(el, 'Save times')!.disabled).toBe(true);
    fixture.componentInstance['setRow'](1, '15:00');
    await settle(fixture);
    button(el, 'Save times')!.click();
    await settle(fixture);

    expect(feelings.setPromptTimes).toHaveBeenCalledWith('child-1', ['07:30', '15:00']);
    expect(saved).toEqual([['07:30', '15:00']]);
    expect(el.textContent).toContain('Saved.');

    button(el, '+ Add a time')!.click();
    button(el, '+ Add a time')!.click();
    await settle(fixture);
    expect(button(el, '+ Add a time')).toBeUndefined();
  });

  it('removes every reminder, which turns them off', async () => {
    const { fixture, feelings, el } = await setup();

    button(el, 'Remove')!.click();
    await settle(fixture);
    button(el, 'Save times')!.click();
    await settle(fixture);

    expect(feelings.setPromptTimes).toHaveBeenCalledWith('child-1', []);
  });

  it('switches the child’s buttons to faces only, naming the child', async () => {
    const { fixture, feelings, el } = await setup();
    const modes: string[] = [];
    fixture.componentInstance.displayModeSaved.subscribe((m) => modes.push(m));

    expect(el.textContent).toContain('Hide the words on Ida’s buttons');
    const toggle = el.querySelector('button[role="switch"]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    toggle.click();
    await settle(fixture);

    expect(feelings.setDisplayMode).toHaveBeenCalledWith('child-1', 'FacesOnly');
    expect(modes).toEqual(['FacesOnly']);
  });

  it('shows faces only as on, and switches it back off', async () => {
    const { fixture, feelings, el } = await setup([], 'FacesOnly');

    const toggle = el.querySelector('button[role="switch"]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    toggle.click();
    await settle(fixture);

    expect(feelings.setDisplayMode).toHaveBeenCalledWith('child-1', 'FacesAndWords');
  });

  describe('the Saved. notice', () => {
    it('is not shown before the first save', async () => {
      const { el } = await setup();

      expect(hasSavedNotice(el)).toBe(false);
      expect(el.querySelectorAll('[role="status"]').length).toBe(0);
    });

    it('is shown after a save', async () => {
      const { fixture, el } = await setup();

      await saveTimes(fixture, el);

      expect(hasSavedNotice(el)).toBe(true);
    });

    it('is cleared when the child changes', async () => {
      const { fixture, el } = await setup();
      await saveTimes(fixture, el);
      expect(hasSavedNotice(el)).toBe(true);

      fixture.componentRef.setInput('childId', 'child-2');
      await settle(fixture);

      expect(hasSavedNotice(el)).toBe(false);
    });

    it('is cleared when a time is edited', async () => {
      const { fixture, el } = await setup();
      await saveTimes(fixture, el);
      expect(hasSavedNotice(el)).toBe(true);

      fixture.componentInstance['setRow'](0, '08:00');
      await settle(fixture);

      expect(hasSavedNotice(el)).toBe(false);
    });

    it('is cleared when a time is added', async () => {
      const { fixture, el } = await setup();
      await saveTimes(fixture, el);
      expect(hasSavedNotice(el)).toBe(true);

      button(el, '+ Add a time')!.click();
      await settle(fixture);

      expect(hasSavedNotice(el)).toBe(false);
    });

    it('is cleared when a time is removed', async () => {
      const { fixture, el } = await setup();
      await saveTimes(fixture, el);
      expect(hasSavedNotice(el)).toBe(true);

      button(el, 'Remove')!.click();
      await settle(fixture);

      expect(hasSavedNotice(el)).toBe(false);
    });
  });

  describe('the Save times button', () => {
    it('is disabled while the settings are locked', async () => {
      const { fixture, el } = await setup();
      expect(button(el, 'Save times')!.disabled).toBe(false);

      fixture.componentRef.setInput('locked', true);
      await settle(fixture);

      expect(button(el, 'Save times')!.disabled).toBe(true);
    });

    it('is disabled while saving and enabled again afterwards', async () => {
      const { fixture, feelings, el } = await setup();
      let resolve!: (times: string[]) => void;
      const deferred = new Promise<string[]>((r) => (resolve = r));
      feelings.setPromptTimes.mockReturnValueOnce(deferred);

      button(el, 'Save times')!.click();
      await settle(fixture);
      expect(button(el, 'Save times')!.disabled).toBe(true);

      resolve(['07:30']);
      await settle(fixture);
      expect(button(el, 'Save times')!.disabled).toBe(false);
    });

    it('is enabled when unlocked, idle and every time is filled in', async () => {
      const { el } = await setup(['07:30', '15:00']);

      expect(button(el, 'Save times')!.disabled).toBe(false);
    });
  });

  describe('the number of reminder times', () => {
    it('never goes above four', async () => {
      const { fixture } = await setup(['07:00', '08:00', '09:00']);
      const component = fixture.componentInstance;

      for (let i = 0; i < 5; i++) {
        component['addRow']();
      }

      expect(component['rows']()).toEqual(['07:00', '08:00', '09:00', '']);
    });

    it('still adds a fourth time at three rows', async () => {
      const { fixture, el } = await setup(['07:00', '08:00', '09:00']);

      button(el, '+ Add a time')!.click();
      await settle(fixture);

      expect(fixture.componentInstance['rows']().length).toBe(4);
      expect(button(el, '+ Add a time')).toBeUndefined();
    });
  });

  describe('removing one of two times', () => {
    it('removing the first keeps the second', async () => {
      const { fixture, feelings, el } = await setup(['07:30', '15:00']);

      removeButtons(el)[0].click();
      await settle(fixture);
      await saveTimes(fixture, el);

      expect(feelings.setPromptTimes).toHaveBeenCalledWith('child-1', ['15:00']);
    });

    it('removing the second keeps the first', async () => {
      const { fixture, feelings, el } = await setup(['07:30', '15:00']);

      removeButtons(el)[1].click();
      await settle(fixture);
      await saveTimes(fixture, el);

      expect(feelings.setPromptTimes).toHaveBeenCalledWith('child-1', ['07:30']);
    });
  });

  describe('when the service fails', () => {
    it('shows an error and emits nothing when saving the times fails', async () => {
      const { fixture, feelings, el } = await setup();
      const saved: string[][] = [];
      fixture.componentInstance.promptTimesSaved.subscribe((t) => saved.push(t));
      feelings.setPromptTimes.mockRejectedValueOnce(new Error('boom'));

      await saveTimes(fixture, el);

      expect(el.textContent).toContain('Unable to save the reminder times.');
      expect(saved).toEqual([]);
      expect(hasSavedNotice(el)).toBe(false);
    });

    it('shows an error and emits nothing when switching the buttons fails', async () => {
      const { fixture, feelings, el } = await setup();
      const modes: string[] = [];
      fixture.componentInstance.displayModeSaved.subscribe((m) => modes.push(m));
      feelings.setDisplayMode.mockRejectedValueOnce(new Error('boom'));

      (el.querySelector('button[role="switch"]') as HTMLButtonElement).click();
      await settle(fixture);

      expect(el.textContent).toContain('Unable to change the buttons.');
      expect(modes).toEqual([]);
    });
  });
});

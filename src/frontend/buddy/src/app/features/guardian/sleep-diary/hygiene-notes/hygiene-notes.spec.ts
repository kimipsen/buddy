import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { SleepDiaryService } from '../../../../core/sleep-diary.service';
import { LateFailures } from '../../../../shared/late-failures/late-failures';
import { HygieneNotes } from './hygiene-notes';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < 2; round++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  fixture.detectChanges();
}

describe('HygieneNotes', () => {
  async function setup(
    service: Partial<SleepDiaryService> = {},
    options: { notes?: string } = { notes: 'Curtains' },
  ) {
    const stub: Partial<SleepDiaryService> = {
      updateHygieneNotes: vi.fn(async () => undefined),
      ...service,
    };

    await TestBed.configureTestingModule({
      imports: [HygieneNotes],
      providers: [{ provide: SleepDiaryService, useValue: stub }, LateFailures],
    }).compileComponents();

    const fixture = TestBed.createComponent(HygieneNotes);
    fixture.componentRef.setInput('childId', 'child-1');
    if (options.notes !== undefined) {
      fixture.componentRef.setInput('notes', options.notes);
    }
    const saved = vi.fn();
    fixture.componentInstance.saved.subscribe(saved);
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const textarea = compiled.querySelector('textarea')!;
    const save = compiled.querySelector('button') as HTMLButtonElement;

    return { fixture, compiled, textarea, save, saved, stub };
  }

  it('shows the saved notes and only enables saving after a change', async () => {
    const { fixture, textarea, save } = await setup();

    expect(textarea.value).toBe('Curtains');
    expect(save.disabled).toBe(true);

    textarea.value = 'Curtains, no screens';
    textarea.dispatchEvent(new Event('input'));
    await settle(fixture);

    expect(save.disabled).toBe(false);
  });

  it('saves trimmed notes and confirms', async () => {
    const { fixture, compiled, textarea, save, saved, stub } = await setup();

    textarea.value = '  No screens after 19:00  ';
    textarea.dispatchEvent(new Event('input'));
    await settle(fixture);
    save.click();
    await settle(fixture);

    expect(stub.updateHygieneNotes).toHaveBeenCalledWith('child-1', 'No screens after 19:00');
    expect(saved).toHaveBeenCalledWith({ childId: 'child-1', value: 'No screens after 19:00' });
    // The parent passes the saved notes back in.
    fixture.componentRef.setInput('notes', 'No screens after 19:00');
    await settle(fixture);
    expect(compiled.querySelector('[role="status"]')?.textContent?.trim()).toBe('Saved.');
  });

  it('shows an error when saving fails', async () => {
    const { fixture, compiled, textarea, save, saved } = await setup({
      updateHygieneNotes: vi.fn(async () => Promise.reject(new Error('boom'))),
    });

    textarea.value = 'x';
    textarea.dispatchEvent(new Event('input'));
    await settle(fixture);
    save.click();
    await settle(fixture);

    expect(compiled.textContent).toContain('Unable to save the notes.');
    expect(saved).not.toHaveBeenCalled();
  });

  it('starts with an empty textarea and Save disabled when no notes are stored', async () => {
    const { textarea, save } = await setup({}, {});

    expect(textarea.value).toBe('');
    expect(save.disabled).toBe(true);
  });

  it('keeps Save disabled when the only edit is trailing whitespace', async () => {
    const { fixture, textarea, save } = await setup();

    textarea.value = 'Curtains  ';
    textarea.dispatchEvent(new Event('input'));
    await settle(fixture);
    expect(save.disabled).toBe(true);

    textarea.value = 'Curtains x';
    textarea.dispatchEvent(new Event('input'));
    await settle(fixture);
    expect(save.disabled).toBe(false);
  });

  it('shows Saved. only after a save and hides it again on the next edit', async () => {
    const { fixture, compiled, textarea, save } = await setup();

    expect(compiled.querySelector('[role="status"]')).toBeNull();

    textarea.value = 'Curtains, no screens';
    textarea.dispatchEvent(new Event('input'));
    await settle(fixture);
    save.click();
    await settle(fixture);
    // The parent passes the saved notes back in.
    fixture.componentRef.setInput('notes', 'Curtains, no screens');
    await settle(fixture);
    expect(compiled.querySelector('[role="status"]')?.textContent?.trim()).toBe('Saved.');

    textarea.value = 'Curtains, no screens, no sugar';
    textarea.dispatchEvent(new Event('input'));
    await settle(fixture);
    expect(compiled.querySelector('[role="status"]')).toBeNull();
  });

  it('does not show Saved. for a different child after the child changes', async () => {
    const { fixture, compiled, textarea, save } = await setup();

    textarea.value = 'Curtains, no screens';
    textarea.dispatchEvent(new Event('input'));
    await settle(fixture);
    save.click();
    await settle(fixture);
    fixture.componentRef.setInput('notes', 'Curtains, no screens');
    await settle(fixture);
    expect(compiled.querySelector('[role="status"]')?.textContent?.trim()).toBe('Saved.');

    fixture.componentRef.setInput('childId', 'child-2');
    fixture.componentRef.setInput('notes', 'Curtains');
    await settle(fixture);

    expect(compiled.querySelector('[role="status"]')).toBeNull();
  });

  describe('the save action per child', () => {
    const saveError = 'Unable to save the notes.';

    // One deferred updateHygieneNotes per child, so a test finishes each child's request on its own.
    async function setupPerChild() {
      const pending = new Map<string, { resolve: () => void; reject: (reason: unknown) => void }>();
      const updateHygieneNotes = vi.fn<SleepDiaryService['updateHygieneNotes']>(
        (childId) =>
          new Promise<void>((resolve, reject) => {
            pending.set(childId, { resolve, reject });
          }),
      );
      const result = await setup({ updateHygieneNotes });

      async function switchTo(childId: string) {
        result.fixture.componentRef.setInput('childId', childId);
        await settle(result.fixture);
      }

      async function save() {
        result.textarea.value = 'No screens';
        result.textarea.dispatchEvent(new Event('input'));
        await settle(result.fixture);
        result.save.click();
        await settle(result.fixture);
      }

      async function fail(childId: string) {
        pending.get(childId)!.reject(new Error('boom'));
        await settle(result.fixture);
      }

      return { ...result, switchTo, save, fail, pending };
    }

    it('case 1: shows no error for the new child when the failure came before the switch', async () => {
      const { compiled, switchTo, save, fail } = await setupPerChild();

      await save();
      await fail('child-1');
      expect(compiled.textContent).toContain(saveError);

      await switchTo('child-2');

      expect(compiled.textContent).not.toContain(saveError);
    });

    it('case 2: shows no error for the new child when the first child’s save fails after the switch', async () => {
      const { compiled, switchTo, save, fail } = await setupPerChild();

      await save();
      await switchTo('child-2');
      await fail('child-1');

      expect(compiled.textContent).not.toContain(saveError);
    });

    it('case 3: keeps the first child’s error off the second child’s page until the second fails, and shows it again on return', async () => {
      const { compiled, switchTo, save, fail } = await setupPerChild();

      await save();
      await fail('child-1');
      await switchTo('child-2');
      expect(compiled.textContent).not.toContain(saveError);

      await save();
      expect(compiled.textContent).not.toContain(saveError);
      await fail('child-2');
      expect(compiled.textContent).toContain(saveError);

      await switchTo('child-1');
      expect(compiled.textContent).toContain(saveError);
    });

    it('keeps Saved. for the child on screen when the other child’s save succeeds later', async () => {
      const { fixture, compiled, switchTo, save, pending } = await setupPerChild();
      const status = () => compiled.querySelector('[role="status"]')?.textContent?.trim();

      await save();
      await switchTo('child-2');
      await save();
      pending.get('child-2')!.resolve();
      // The parent passes the saved notes back in.
      fixture.componentRef.setInput('notes', 'No screens');
      await settle(fixture);
      expect(status()).toBe('Saved.');

      pending.get('child-1')!.resolve();
      await settle(fixture);
      expect(status()).toBe('Saved.');
    });

    it('case 4: keeps the first child’s Save disabled while it is pending, and the second child’s enabled', async () => {
      const { fixture, compiled, switchTo, save, pending } = await setupPerChild();
      const button = () => compiled.querySelector('button') as HTMLButtonElement;

      await save();
      expect(button().disabled).toBe(true);

      await switchTo('child-2');
      expect(button().disabled).toBe(false);

      await switchTo('child-1');
      expect(button().disabled).toBe(true);

      pending.get('child-1')!.resolve();
      await settle(fixture);

      expect(button().disabled).toBe(false);
    });
  });

  describe('a failure the form no longer shows (late failures)', () => {
    async function setupLate() {
      const pending: { reject: (reason: unknown) => void; resolve: () => void }[] = [];
      const updateHygieneNotes = vi.fn<SleepDiaryService['updateHygieneNotes']>(
        () => new Promise<void>((resolve, reject) => pending.push({ resolve, reject })),
      );
      const result = await setup({ updateHygieneNotes });
      const lateFailures = TestBed.inject(LateFailures);

      async function save() {
        result.textarea.value = 'No screens';
        result.textarea.dispatchEvent(new Event('input'));
        await settle(result.fixture);
        result.save.click();
        await settle(result.fixture);
      }
      async function switchTo(childId: string) {
        result.fixture.componentRef.setInput('childId', childId);
        await settle(result.fixture);
      }

      return { ...result, pending, lateFailures, save, switchTo };
    }

    it('reports a save that fails after a switch, and shows nothing for the new child', async () => {
      const { fixture, compiled, pending, lateFailures, save, switchTo } = await setupLate();

      await save();
      await switchTo('child-2');
      pending[0].reject(new Error('500'));
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([
        { childId: 'child-1', messageKey: 'sleepDiary.hygiene.lateSaveError' },
      ]);
      expect(compiled.textContent).not.toContain('Unable to save the notes.');
    });

    it('reports nothing when the child stays selected, and shows the in-form error', async () => {
      const { fixture, compiled, pending, lateFailures, save } = await setupLate();

      await save();
      pending[0].reject(new Error('500'));
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([]);
      expect(compiled.textContent).toContain('Unable to save the notes.');
    });

    it('A -> B -> A: the form shows its own error and nothing extra is reported', async () => {
      const { fixture, compiled, pending, lateFailures, save, switchTo } = await setupLate();

      await save();
      await switchTo('child-2');
      await switchTo('child-1');
      pending[0].reject(new Error('500'));
      await settle(fixture);

      expect(compiled.textContent).toContain('Unable to save the notes.');
      expect(lateFailures.entries()).toEqual([]);
    });

    it('reports nothing for a save that succeeds after a switch', async () => {
      const { fixture, pending, lateFailures, save, switchTo } = await setupLate();

      await save();
      await switchTo('child-2');
      pending[0].resolve();
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([]);
    });

    it('throws without a LateFailures provider', async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [HygieneNotes],
        providers: [{ provide: SleepDiaryService, useValue: {} }],
      }).compileComponents();

      expect(() => TestBed.createComponent(HygieneNotes)).toThrow();
    });
  });
});

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { FlashCardSet, FlashCardsService } from '../../../../core/flash-cards.service';
import { FlashCardLibrary } from './flash-card-library';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < 3; round++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  fixture.detectChanges();
}

function mathSet(overrides: Partial<FlashCardSet> = {}): FlashCardSet {
  return {
    id: 'set-math',
    ownerId: 'g1',
    name: 'Plus up to 20',
    kind: 'Math',
    math: { operation: 'Addition', limit: 20 },
    cards: [],
    uniqueCardCount: 231,
    builtInKey: null,
    exampleCard: null,
    ...overrides,
  };
}

function textSet(overrides: Partial<FlashCardSet> = {}): FlashCardSet {
  return {
    id: 'set-text',
    ownerId: 'g1',
    name: 'Capitals',
    kind: 'Text',
    math: null,
    cards: [],
    uniqueCardCount: 0,
    builtInKey: null,
    exampleCard: null,
    ...overrides,
  };
}

function setup(sets: FlashCardSet[], service: Partial<FlashCardsService> = {}) {
  TestBed.configureTestingModule({
    providers: [{ provide: FlashCardsService, useValue: service }],
  });
  const fixture = TestBed.createComponent(FlashCardLibrary);
  fixture.componentRef.setInput('sets', sets);
  const saved: FlashCardSet[] = [];
  const deleted: string[] = [];
  fixture.componentInstance.setSaved.subscribe((set) => saved.push(set));
  fixture.componentInstance.setDeleted.subscribe((id) => deleted.push(id));
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, saved, deleted };
}

function button(el: HTMLElement, text: string): HTMLButtonElement {
  const found = Array.from(el.querySelectorAll('button')).find((b) =>
    b.textContent?.trim().startsWith(text),
  );
  expect(found, text).toBeDefined();
  return found!;
}

function type(el: HTMLElement, selector: string, value: string): void {
  const input = el.querySelector<HTMLInputElement>(selector)!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

// A promise settled by the test, to hold a service call pending while the busy state is checked.
function deferred<T = void>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Like `button`, but scoped: the set form, the card form and the delete confirmation each have
// their own Cancel button.
function buttonIn(root: Element, text: string): HTMLButtonElement {
  const found = Array.from(root.querySelectorAll('button')).find((b) =>
    b.textContent?.trim().startsWith(text),
  );
  expect(found, text).toBeDefined();
  return found!;
}

function setForm(el: HTMLElement): HTMLFormElement {
  return el.querySelector('form')!;
}

// The card form sits inside the set form; its inputs and Save card button share this container.
function cardForm(el: HTMLElement): HTMLElement {
  return el.querySelector('#flashCardQuestion')!.closest<HTMLElement>('.space-y-3')!;
}

function radio(el: HTMLElement, text: string): void {
  const found = Array.from(el.querySelectorAll<HTMLButtonElement>('button[role="radio"]')).find(
    (r) => r.textContent?.trim() === text,
  );
  expect(found, text).toBeDefined();
  found!.click();
}

function textSetWithCards(overrides: Partial<FlashCardSet> = {}): FlashCardSet {
  return textSet({
    cards: [
      { id: 'c1', question: 'Cat', answer: 'Kat' },
      { id: 'c2', question: 'Dog', answer: 'Hund' },
    ],
    uniqueCardCount: 2,
    ...overrides,
  });
}

// The template has three kinds of role="alert": the page-level error (a direct child of the
// card), the errors inside the set and card forms, and the delete confirmation. A bare
// `[role="alert"]` query cannot tell them apart, so tests go through these three.
function topError(el: HTMLElement): HTMLElement | null {
  return el.querySelector<HTMLElement>('app-card > [role="alert"]');
}

// Only the form's own error: the card form, and its error, is nested inside the set form.
function formError(form: Element): HTMLElement | null {
  return form.querySelector<HTMLElement>(':scope > [role="alert"]');
}

function confirmation(el: HTMLElement): HTMLElement | null {
  return (
    Array.from(el.querySelectorAll<HTMLElement>('[role="alert"]')).find((alert) =>
      alert.textContent?.includes('Delete the set'),
    ) ?? null
  );
}

async function setupWith(sets: FlashCardSet[], service: Partial<FlashCardsService> = {}) {
  const context = setup(sets, service);
  await settle(context.fixture);
  return context;
}

describe('FlashCardLibrary', () => {
  it('shows an empty message with no sets', async () => {
    const { fixture, el } = setup([]);
    await settle(fixture);

    expect(el.textContent).toContain('No card sets yet.');
  });

  it('lists the sets with what each one is', async () => {
    const { fixture, el } = setup([
      mathSet(),
      mathSet({ id: 'm2', name: 'Sevens', math: { operation: 'Multiplication', limit: 7 } }),
      mathSet({ id: 'm3', name: 'Shares', math: { operation: 'Division', limit: 4 } }),
      textSet({
        cards: [{ id: 'c1', question: 'France', answer: 'Paris' }],
        uniqueCardCount: 1,
      }),
    ]);
    await settle(fixture);

    const text = el.textContent ?? '';
    expect(text).toContain('Addition up to 20');
    expect(text).toContain('Multiplication: the 7 table');
    expect(text).toContain('Division by 4');
    expect(text).toContain('1 cards');
  });

  it('creates a maths set from the rule, with a live example card', async () => {
    const created = mathSet({
      id: 'new',
      name: 'Take away',
      math: { operation: 'Subtraction', limit: 10 },
    });
    const createSet = vi.fn().mockResolvedValue(created);
    const { fixture, el, saved } = setup([], { createSet });
    await settle(fixture);

    button(el, 'New set').click();
    await settle(fixture);
    type(el, '#flashSetName', ' Take away ');
    expect(el.querySelector('[data-testid="math-example"]')?.textContent).toContain('10 + 10 = 20');

    el.querySelectorAll<HTMLButtonElement>('button[role="radio"]').forEach((radio) => {
      if (radio.textContent?.trim() === 'Subtraction') {
        radio.click();
      }
    });
    await settle(fixture);
    type(el, '#flashSetLimit', '10');
    await settle(fixture);
    expect(el.querySelector('[data-testid="math-example"]')?.textContent).toContain('10 − 5 = 5');

    button(el, 'Save set').click();
    await settle(fixture);

    expect(createSet).toHaveBeenCalledExactlyOnceWith({
      name: 'Take away',
      kind: 'Math',
      math: { operation: 'Subtraction', limit: 10 },
    });
    expect(saved).toEqual([created]);
    expect(el.querySelector('#flashSetName')).toBeNull();
  });

  it('labels the number for a times table and a divisor', async () => {
    const { fixture, el } = setup([]);
    await settle(fixture);
    button(el, 'New set').click();
    await settle(fixture);
    expect(el.textContent).toContain('Highest number');

    button(el, 'Multiplication').click();
    await settle(fixture);
    expect(el.textContent).toContain('Times table');
    expect(el.querySelector<HTMLInputElement>('#flashSetLimit')?.value).toBe('7');

    button(el, 'Division').click();
    await settle(fixture);
    expect(el.textContent).toContain('Divide by');
  });

  it('creates a text set, then lets cards be added to it', async () => {
    const created = textSet({ id: 'new-text', name: 'Animals' });
    const withCard = {
      ...created,
      cards: [{ id: 'c1', question: 'Cat', answer: 'Kat' }],
      uniqueCardCount: 1,
    };
    const createSet = vi.fn().mockResolvedValue(created);
    const addCard = vi.fn().mockResolvedValue(withCard);
    const sets: FlashCardSet[] = [];
    const { fixture, el, saved } = setup(sets, { createSet, addCard });
    await settle(fixture);

    button(el, 'New set').click();
    await settle(fixture);
    button(el, 'Text').click();
    await settle(fixture);
    expect(el.querySelector('#flashSetLimit')).toBeNull();
    type(el, '#flashSetName', 'Animals');
    button(el, 'Save set').click();
    await settle(fixture);

    expect(createSet).toHaveBeenCalledExactlyOnceWith({ name: 'Animals', kind: 'Text' });
    expect(saved).toEqual([created]);

    // The page puts the new set in the list; the form stays open for its cards.
    fixture.componentRef.setInput('sets', [created]);
    await settle(fixture);
    expect(el.textContent).toContain('No cards in this set yet.');

    button(el, 'Add card').click();
    await settle(fixture);
    type(el, '#flashCardQuestion', ' Cat ');
    type(el, '#flashCardAnswer', 'Kat');
    button(el, 'Save card').click();
    await settle(fixture);

    expect(addCard).toHaveBeenCalledExactlyOnceWith('new-text', { question: 'Cat', answer: 'Kat' });
    expect(saved.at(-1)).toEqual(withCard);

    fixture.componentRef.setInput('sets', [withCard]);
    await settle(fixture);
    expect(el.textContent).toContain('Cat → Kat');
  });

  it('edits and removes a card of a text set', async () => {
    const card = { id: 'c1', question: 'Cat', answer: 'Kat' };
    const set = textSet({ cards: [card], uniqueCardCount: 1 });
    const updated = { ...set, cards: [{ ...card, answer: 'Kat!' }] };
    const updateCard = vi.fn().mockResolvedValue(updated);
    const removeCard = vi.fn().mockResolvedValue(undefined);
    const { fixture, el, saved } = setup([set], { updateCard, removeCard });
    await settle(fixture);

    button(el, 'Edit Capitals').click();
    await settle(fixture);
    button(el, 'Edit card').click();
    await settle(fixture);
    expect(el.querySelector<HTMLInputElement>('#flashCardQuestion')?.value).toBe('Cat');
    type(el, '#flashCardAnswer', 'Kat!');
    button(el, 'Save card').click();
    await settle(fixture);
    expect(updateCard).toHaveBeenCalledExactlyOnceWith('set-text', 'c1', {
      question: 'Cat',
      answer: 'Kat!',
    });
    expect(saved).toEqual([updated]);

    button(el, 'Remove card').click();
    await settle(fixture);
    expect(removeCard).toHaveBeenCalledExactlyOnceWith('set-text', 'c1');
    expect(saved.at(-1)).toEqual({ ...set, cards: [], uniqueCardCount: 0 });
  });

  it('saves an edited maths set under its id and keeps the kind fixed', async () => {
    const set = mathSet();
    const updated = { ...set, name: 'Plus', math: { operation: 'Addition' as const, limit: 30 } };
    const updateSet = vi.fn().mockResolvedValue(updated);
    const { fixture, el, saved } = setup([set], { updateSet });
    await settle(fixture);

    button(el, 'Edit Plus up to 20').click();
    await settle(fixture);
    expect(el.textContent).not.toContain('Kind of set');
    type(el, '#flashSetName', 'Plus');
    type(el, '#flashSetLimit', '30');
    button(el, 'Save set').click();
    await settle(fixture);

    expect(updateSet).toHaveBeenCalledExactlyOnceWith('set-math', {
      name: 'Plus',
      math: { operation: 'Addition', limit: 30 },
    });
    expect(saved).toEqual([updated]);
    expect(el.querySelector('#flashSetName')).toBeNull();
  });

  it('rejects a blank name and an out-of-range number without calling the API', async () => {
    const createSet = vi.fn();
    const { fixture, el } = setup([], { createSet });
    await settle(fixture);

    button(el, 'New set').click();
    await settle(fixture);
    button(el, 'Save set').click();
    await settle(fixture);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Could not save');

    type(el, '#flashSetName', 'Big');
    type(el, '#flashSetLimit', '101');
    button(el, 'Save set').click();
    await settle(fixture);

    expect(createSet).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('shows an error and keeps the form when saving fails', async () => {
    const createSet = vi.fn().mockRejectedValue(new Error('boom'));
    const { fixture, el, saved } = setup([], { createSet });
    await settle(fixture);

    button(el, 'New set').click();
    await settle(fixture);
    type(el, '#flashSetName', 'X');
    button(el, 'Save set').click();
    await settle(fixture);

    expect(saved).toEqual([]);
    expect(el.querySelector('#flashSetName')).not.toBeNull();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Could not save. Try again.');
  });

  it('asks before deleting, and cancel deletes nothing', async () => {
    const deleteSet = vi.fn().mockResolvedValue(undefined);
    const { fixture, el, deleted } = setup([mathSet()], { deleteSet });
    await settle(fixture);

    button(el, 'Delete Plus up to 20').click();
    await settle(fixture);
    expect(el.textContent).toContain('Delete the set “Plus up to 20”?');

    button(el, 'Cancel').click();
    await settle(fixture);
    expect(el.textContent).not.toContain('Delete the set');
    expect(deleteSet).not.toHaveBeenCalled();

    button(el, 'Delete Plus up to 20').click();
    await settle(fixture);
    const confirm = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Delete',
    )!;
    confirm.click();
    await settle(fixture);

    expect(deleteSet).toHaveBeenCalledExactlyOnceWith('set-math');
    expect(deleted).toEqual(['set-math']);
  });

  it('keeps the set when deleting fails', async () => {
    const deleteSet = vi.fn().mockRejectedValue(new Error('boom'));
    const { fixture, el, deleted } = setup([mathSet()], { deleteSet });
    await settle(fixture);

    button(el, 'Delete Plus up to 20').click();
    await settle(fixture);
    Array.from(el.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Delete')!
      .click();
    await settle(fixture);

    expect(deleted).toEqual([]);
    expect(el.textContent).toContain('Could not save. Try again.');
  });

  describe('new set form', () => {
    const limitValue = (el: HTMLElement) =>
      el.querySelector<HTMLInputElement>('#flashSetLimit')?.value;

    it('starts each operation with its own default number', async () => {
      const { fixture, el } = await setupWith([]);
      button(el, 'New set').click();
      await settle(fixture);
      expect(limitValue(el)).toBe('20');

      radio(el, 'Multiplication');
      await settle(fixture);
      expect(limitValue(el)).toBe('7');

      radio(el, 'Subtraction');
      await settle(fixture);
      expect(limitValue(el)).toBe('20');

      radio(el, 'Division');
      await settle(fixture);
      expect(limitValue(el)).toBe('7');
    });

    it('cancel closes the set form', async () => {
      const { fixture, el } = await setupWith([]);
      button(el, 'New set').click();
      await settle(fixture);
      expect(el.querySelector('#flashSetName')).not.toBeNull();

      buttonIn(setForm(el), 'Cancel').click();
      await settle(fixture);

      expect(el.querySelector('#flashSetName')).toBeNull();
      expect(setForm(el)).toBeNull();
      expect(button(el, 'New set')).toBeDefined();
    });

    it('shows a validation error inside the set form, not at the top', async () => {
      const createSet = vi.fn();
      const { fixture, el } = await setupWith([], { createSet });
      button(el, 'New set').click();
      await settle(fixture);

      buttonIn(setForm(el), 'Save set').click();
      await settle(fixture);

      expect(formError(setForm(el))?.textContent).toContain('Could not save. Try again.');
      expect(topError(el)).toBeNull();
      expect(createSet).not.toHaveBeenCalled();
    });

    it('disables Save set while saving, and shows a failed save inside the form', async () => {
      const pending = deferred<FlashCardSet>();
      const createSet = vi.fn().mockReturnValue(pending.promise);
      const { fixture, el, saved } = await setupWith([], { createSet });
      button(el, 'New set').click();
      await settle(fixture);
      type(el, '#flashSetName', 'Take away');

      buttonIn(setForm(el), 'Save set').click();
      await settle(fixture);

      expect(createSet).toHaveBeenCalledExactlyOnceWith({
        name: 'Take away',
        kind: 'Math',
        math: { operation: 'Addition', limit: 20 },
      });
      expect(buttonIn(setForm(el), 'Save set').disabled).toBe(true);

      pending.reject(new Error('boom'));
      await settle(fixture);

      expect(formError(setForm(el))?.textContent).toContain('Could not save. Try again.');
      expect(topError(el)).toBeNull();
      expect(buttonIn(setForm(el), 'Save set').disabled).toBe(false);
      expect(saved).toEqual([]);
    });

    it('loads the number of the maths set being edited', async () => {
      const sevens = mathSet({
        id: 'm2',
        name: 'Sevens',
        math: { operation: 'Multiplication', limit: 7 },
      });
      const { fixture, el } = await setupWith([sevens]);

      button(el, 'Edit Sevens').click();
      await settle(fixture);

      expect(limitValue(el)).toBe('7');
      const checked = Array.from(el.querySelectorAll('button[role="radio"]')).filter(
        (r) => r.getAttribute('aria-checked') === 'true',
      );
      expect(checked.map((r) => r.textContent?.trim())).toEqual(['Multiplication']);
    });
  });

  describe('card form and delete confirmation', () => {
    it('cancel in the card form closes only the card form', async () => {
      const { fixture, el } = await setupWith([textSetWithCards()]);
      button(el, 'Edit Capitals').click();
      await settle(fixture);
      button(el, 'Add card').click();
      await settle(fixture);
      expect(el.querySelector('#flashCardQuestion')).not.toBeNull();

      buttonIn(cardForm(el), 'Cancel').click();
      await settle(fixture);

      expect(el.querySelector('#flashCardQuestion')).toBeNull();
      expect(button(el, 'Add card')).toBeDefined();
      expect(el.querySelector('#flashSetName')).not.toBeNull();
    });

    it('closes the confirmation after a successful delete', async () => {
      const deleteSet = vi.fn().mockResolvedValue(undefined);
      const { fixture, el, deleted } = await setupWith([mathSet()], { deleteSet });
      button(el, 'Delete Plus up to 20').click();
      await settle(fixture);
      expect(confirmation(el)).not.toBeNull();

      buttonIn(confirmation(el)!, 'Delete').click();
      await settle(fixture);

      expect(deleteSet).toHaveBeenCalledExactlyOnceWith('set-math');
      expect(deleted).toEqual(['set-math']);
      expect(confirmation(el)).toBeNull();
      expect(el.querySelector('[data-set-id="set-math"]')).not.toBeNull();
    });
  });

  describe('delete flow', () => {
    const saveError = 'Could not save. Try again.';
    const plusA = () => mathSet({ id: 'set-a', name: 'Plus A' });
    const plusB = () => mathSet({ id: 'set-b', name: 'Plus B' });

    // Asks to delete `name`, confirms, and leaves the failed delete showing its error.
    async function failDelete(sets: FlashCardSet[], name: string) {
      const deleteSet = vi.fn().mockRejectedValue(new Error('boom'));
      const context = await setupWith(sets, { deleteSet });
      button(context.el, `Delete ${name}`).click();
      await settle(context.fixture);
      buttonIn(confirmation(context.el)!, 'Delete').click();
      await settle(context.fixture);
      return { ...context, deleteSet };
    }

    it('opening a new set starts from a clean state', async () => {
      const { fixture, el, deleteSet } = await failDelete([plusA()], 'Plus A');
      expect(deleteSet).toHaveBeenCalledExactlyOnceWith('set-a');
      expect(topError(el)?.textContent).toContain(saveError);
      expect(confirmation(el)).not.toBeNull();

      button(el, 'New set').click();
      await settle(fixture);
      expect(topError(el)).toBeNull();

      buttonIn(setForm(el), 'Cancel').click();
      await settle(fixture);
      expect(confirmation(el)).toBeNull();
    });

    it('editing a set starts from a clean state', async () => {
      const { fixture, el, deleteSet } = await failDelete([plusA()], 'Plus A');
      expect(deleteSet).toHaveBeenCalledExactlyOnceWith('set-a');
      expect(topError(el)?.textContent).toContain(saveError);
      expect(confirmation(el)).not.toBeNull();

      button(el, 'Edit Plus A').click();
      await settle(fixture);
      expect(topError(el)).toBeNull();

      buttonIn(setForm(el), 'Cancel').click();
      await settle(fixture);
      expect(confirmation(el)).toBeNull();
    });

    it('asking to delete another set clears the earlier error', async () => {
      const { fixture, el, deleteSet } = await failDelete([plusA(), plusB()], 'Plus A');
      expect(deleteSet).toHaveBeenCalledExactlyOnceWith('set-a');
      expect(topError(el)?.textContent).toContain(saveError);

      button(el, 'Delete Plus B').click();
      await settle(fixture);

      expect(topError(el)).toBeNull();
      expect(confirmation(el)?.textContent).toContain('Plus B');
      expect(confirmation(el)?.textContent).not.toContain('Plus A');
    });

    it('disables the confirm button while the delete is pending', async () => {
      const pending = deferred<void>();
      const deleteSet = vi.fn().mockReturnValue(pending.promise);
      const { fixture, el, deleted } = await setupWith([plusA(), plusB()], { deleteSet });
      button(el, 'Delete Plus A').click();
      await settle(fixture);
      expect(buttonIn(confirmation(el)!, 'Delete').disabled).toBe(false);

      buttonIn(confirmation(el)!, 'Delete').click();
      await settle(fixture);

      expect(deleteSet).toHaveBeenCalledExactlyOnceWith('set-a');
      expect(buttonIn(confirmation(el)!, 'Delete').disabled).toBe(true);
      expect(deleted).toEqual([]);

      pending.resolve();
      await settle(fixture);
      expect(deleted).toEqual(['set-a']);
    });

    it('closes the editor of the set that is deleted meanwhile', async () => {
      const pending = deferred<void>();
      const deleteSet = vi.fn().mockReturnValue(pending.promise);
      const { fixture, el, deleted } = await setupWith([plusA(), plusB()], { deleteSet });
      button(el, 'Delete Plus A').click();
      await settle(fixture);
      buttonIn(confirmation(el)!, 'Delete').click();
      await settle(fixture);
      button(el, 'Edit Plus A').click();
      await settle(fixture);
      expect(el.querySelector<HTMLInputElement>('#flashSetName')?.value).toBe('Plus A');

      pending.resolve();
      await settle(fixture);

      expect(deleteSet).toHaveBeenCalledExactlyOnceWith('set-a');
      expect(deleted).toEqual(['set-a']);
      expect(el.querySelector('#flashSetName')).toBeNull();
      expect(setForm(el)).toBeNull();
    });

    it('keeps the editor of another set open when a set is deleted meanwhile', async () => {
      const pending = deferred<void>();
      const deleteSet = vi.fn().mockReturnValue(pending.promise);
      const { fixture, el, deleted } = await setupWith([plusA(), plusB()], { deleteSet });
      button(el, 'Delete Plus A').click();
      await settle(fixture);
      buttonIn(confirmation(el)!, 'Delete').click();
      await settle(fixture);
      button(el, 'Edit Plus B').click();
      await settle(fixture);

      pending.resolve();
      await settle(fixture);

      expect(deleteSet).toHaveBeenCalledExactlyOnceWith('set-a');
      expect(deleted).toEqual(['set-a']);
      expect(el.querySelector<HTMLInputElement>('#flashSetName')?.value).toBe('Plus B');
    });
  });

  describe('card tests', () => {
    const saveError = 'Could not save. Try again.';
    const cat = { id: 'c1', question: 'Cat', answer: 'Kat' };
    const dog = { id: 'c2', question: 'Dog', answer: 'Hund' };
    const bird = { id: 'c3', question: 'Owl', answer: 'Ugle' };

    async function editWithCardForm(set: FlashCardSet, service: Partial<FlashCardsService>) {
      const context = await setupWith([set], service);
      button(context.el, `Edit ${set.name}`).click();
      await settle(context.fixture);
      button(context.el, 'Add card').click();
      await settle(context.fixture);
      return context;
    }

    it('shows the cards of the set being edited, not of another set', async () => {
      const animals = textSetWithCards({ id: 'a', name: 'Animals' });
      const birds = textSetWithCards({ id: 'b', name: 'Birds', cards: [{ ...bird }] });
      const { fixture, el } = await setupWith([animals, birds]);

      button(el, 'Edit Birds').click();
      await settle(fixture);
      expect(el.textContent).toContain('Owl → Ugle');
      expect(el.textContent).not.toContain('Cat → Kat');

      fixture.componentRef.setInput('sets', [
        animals,
        { ...birds, cards: [bird, { id: 'b2', question: 'Hen', answer: 'Høne' }] },
      ]);
      await settle(fixture);
      expect(el.textContent).toContain('Owl → Ugle');
      expect(el.textContent).toContain('Hen → Høne');
      expect(el.textContent).not.toContain('Cat → Kat');
    });

    it('cancel clears a lingering error', async () => {
      const removeCard = vi.fn().mockRejectedValue(new Error('boom'));
      const { fixture, el } = await setupWith([textSetWithCards()], { removeCard });
      button(el, 'Edit Capitals').click();
      await settle(fixture);
      button(el, 'Remove card').click();
      await settle(fixture);
      expect(removeCard).toHaveBeenCalledExactlyOnceWith('set-text', 'c1');
      expect(topError(el)?.textContent).toContain(saveError);

      buttonIn(setForm(el), 'Cancel').click();
      await settle(fixture);

      expect(topError(el)).toBeNull();
      expect(el.textContent).not.toContain(saveError);
    });

    describe('stale card form', () => {
      async function closeEditorWithOpenCardForm() {
        const updateSet = vi.fn().mockResolvedValue(textSetWithCards({ id: 'a', name: 'Animals' }));
        const createSet = vi.fn().mockResolvedValue(textSet({ id: 'new', name: 'Fresh' }));
        const context = await setupWith(
          [
            textSetWithCards({ id: 'a', name: 'Animals' }),
            textSetWithCards({ id: 'b', name: 'Birds' }),
          ],
          { updateSet, createSet },
        );
        button(context.el, 'Edit Animals').click();
        await settle(context.fixture);
        button(context.el, 'Add card').click();
        await settle(context.fixture);
        buttonIn(setForm(context.el), 'Save set').click();
        await settle(context.fixture);
        expect(updateSet).toHaveBeenCalledOnce();
        expect(context.el.querySelector('#flashCardQuestion')).toBeNull();
        return { ...context, createSet };
      }

      it('editing another set starts without a card form', async () => {
        const { fixture, el } = await closeEditorWithOpenCardForm();

        button(el, 'Edit Birds').click();
        await settle(fixture);

        expect(el.querySelector('#flashCardQuestion')).toBeNull();
        expect(button(el, 'Add card')).toBeDefined();
      });

      it('a new set starts without a card form', async () => {
        const { fixture, el, createSet } = await closeEditorWithOpenCardForm();

        button(el, 'New set').click();
        await settle(fixture);
        button(el, 'Text').click();
        await settle(fixture);
        type(el, '#flashSetName', 'Fresh');
        buttonIn(setForm(el), 'Save set').click();
        await settle(fixture);
        expect(createSet).toHaveBeenCalledOnce();
        fixture.componentRef.setInput('sets', [textSet({ id: 'new', name: 'Fresh' })]);
        await settle(fixture);

        expect(el.querySelector('#flashCardQuestion')).toBeNull();
        expect(button(el, 'Add card')).toBeDefined();
      });
    });

    it('shows the card validation and save errors inside the card form', async () => {
      const pending = deferred<FlashCardSet>();
      const addCard = vi.fn().mockReturnValue(pending.promise);
      const { fixture, el } = await editWithCardForm(textSet(), { addCard });

      buttonIn(cardForm(el), 'Save card').click();
      await settle(fixture);
      expect(formError(cardForm(el))?.textContent).toContain(saveError);
      expect(topError(el)).toBeNull();
      expect(addCard).not.toHaveBeenCalled();

      type(el, '#flashCardQuestion', 'Cat');
      type(el, '#flashCardAnswer', 'Kat');
      buttonIn(cardForm(el), 'Save card').click();
      await settle(fixture);
      expect(addCard).toHaveBeenCalledExactlyOnceWith('set-text', {
        question: 'Cat',
        answer: 'Kat',
      });
      expect(buttonIn(cardForm(el), 'Save card').disabled).toBe(true);

      pending.reject(new Error('boom'));
      await settle(fixture);
      expect(formError(cardForm(el))?.textContent).toContain(saveError);
      expect(topError(el)).toBeNull();
      expect(buttonIn(cardForm(el), 'Save card').disabled).toBe(false);
    });

    it('disables only the Remove card button of the card being removed', async () => {
      const pending = deferred<void>();
      const removeCard = vi.fn().mockReturnValue(pending.promise);
      const { fixture, el } = await setupWith([textSetWithCards()], { removeCard });
      button(el, 'Edit Capitals').click();
      await settle(fixture);
      const removes = () =>
        Array.from(el.querySelectorAll('button')).filter((b) =>
          b.textContent?.trim().startsWith('Remove card'),
        );
      expect(removes()).toHaveLength(2);

      removes()[0]!.click();
      await settle(fixture);

      expect(removeCard).toHaveBeenCalledExactlyOnceWith('set-text', 'c1');
      expect(removes()[0]!.disabled).toBe(true);
      expect(removes()[1]!.disabled).toBe(false);

      pending.resolve();
      await settle(fixture);
    });

    it('starts a new card with empty question and answer', async () => {
      const { el } = await editWithCardForm(textSet(), {});

      expect(el.querySelector<HTMLInputElement>('#flashCardQuestion')?.value).toBe('');
      expect(el.querySelector<HTMLInputElement>('#flashCardAnswer')?.value).toBe('');
    });

    it.each([
      { question: 'Cat', answer: '   ' },
      { question: '', answer: 'Kat' },
      { question: 'Cat', answer: '' },
    ])('rejects the card $question / $answer without calling the API', async (input) => {
      const addCard = vi.fn();
      const { fixture, el } = await editWithCardForm(textSet(), { addCard });
      type(el, '#flashCardQuestion', input.question);
      type(el, '#flashCardAnswer', input.answer);

      buttonIn(cardForm(el), 'Save card').click();
      await settle(fixture);

      expect(addCard).not.toHaveBeenCalled();
      expect(formError(cardForm(el))?.textContent).toContain(saveError);
    });

    it('trims the question and answer of a new card', async () => {
      const addCard = vi.fn().mockResolvedValue(textSetWithCards());
      const { fixture, el } = await editWithCardForm(textSet(), { addCard });
      type(el, '#flashCardQuestion', ' Cat ');
      type(el, '#flashCardAnswer', ' Kat ');

      buttonIn(cardForm(el), 'Save card').click();
      await settle(fixture);

      expect(addCard).toHaveBeenCalledExactlyOnceWith('set-text', {
        question: 'Cat',
        answer: 'Kat',
      });
    });

    it('closes the card form after a saved card and keeps the set form open', async () => {
      const addCard = vi.fn().mockResolvedValue(textSetWithCards());
      const { fixture, el } = await editWithCardForm(textSet(), { addCard });
      type(el, '#flashCardQuestion', 'Cat');
      type(el, '#flashCardAnswer', 'Kat');

      buttonIn(cardForm(el), 'Save card').click();
      await settle(fixture);

      expect(addCard).toHaveBeenCalledOnce();
      expect(el.querySelector('#flashCardQuestion')).toBeNull();
      expect(button(el, 'Add card')).toBeDefined();
      expect(el.querySelector('#flashSetName')).not.toBeNull();
    });

    it('emits nothing and shows the error when removing a card fails', async () => {
      const removeCard = vi.fn().mockRejectedValue(new Error('boom'));
      const { fixture, el, saved } = await setupWith([textSetWithCards()], { removeCard });
      button(el, 'Edit Capitals').click();
      await settle(fixture);

      button(el, 'Remove card').click();
      await settle(fixture);

      expect(removeCard).toHaveBeenCalledExactlyOnceWith('set-text', 'c1');
      expect(saved).toEqual([]);
      expect(topError(el)?.textContent).toContain(saveError);
    });

    it('emits the remaining cards and their count after removing one', async () => {
      const set = textSet({ cards: [cat, dog, bird], uniqueCardCount: 3 });
      const removeCard = vi.fn().mockResolvedValue(undefined);
      const { fixture, el, saved } = await setupWith([set], { removeCard });
      button(el, 'Edit Capitals').click();
      await settle(fixture);

      button(el, 'Remove card').click();
      await settle(fixture);

      expect(removeCard).toHaveBeenCalledExactlyOnceWith('set-text', 'c1');
      expect(saved.at(-1)).toEqual({ ...set, cards: [dog, bird], uniqueCardCount: 2 });
    });
  });

  describe('built-in sets', () => {
    const clockCard = {
      key: 'clock:3:30',
      question: 'Hvad er klokken?',
      answer: 'halv fire (3:30)',
      math: null,
      clock: { hour: 3, minute: 30 },
    };
    const builtIn = (overrides: Partial<FlashCardSet> = {}): FlashCardSet => ({
      id: 'b-clock1',
      ownerId: null,
      name: 'Klokken: hele timer',
      kind: 'BuiltIn',
      math: null,
      cards: [],
      uniqueCardCount: 12,
      builtInKey: 'clock:1',
      exampleCard: clockCard,
      ...overrides,
    });

    it('groups only the built-in sets as read-only', async () => {
      const { fixture, el } = setup([builtIn(), mathSet(), textSet()]);
      await settle(fixture);

      const group = el.querySelector<HTMLElement>('[data-testid="built-in-sets"]')!;
      expect(group.querySelectorAll('[data-set-id]')).toHaveLength(1);
      expect(group.querySelector('[data-set-id="b-clock1"]')).not.toBeNull();
      expect(group.querySelector('[data-set-id="set-math"]')).toBeNull();
      expect(el.querySelector('[data-set-id="set-math"]')).not.toBeNull();
      expect(el.querySelector('[data-set-id="set-text"]')).not.toBeNull();
    });

    it('shows a read-only group below the own sets, with the name, badge and count', async () => {
      const { fixture, el } = setup([builtIn(), mathSet()]);
      await settle(fixture);

      const group = el.querySelector<HTMLElement>('[data-testid="built-in-sets"]')!;
      expect(group.textContent).toContain('Built-in sets');
      expect(group.textContent).toContain('Clock: whole hours');
      expect(group.textContent).toContain('12 cards');
      expect(group.querySelector('[data-testid="kind-badge"]')?.textContent).toContain('Built-in');
      expect(group.querySelectorAll('button')).toHaveLength(0);
      expect(el.textContent!.indexOf('Plus up to 20')).toBeLessThan(
        el.textContent!.indexOf('Built-in sets'),
      );
      expect(el.querySelectorAll('[data-set-id="set-math"] button')).toHaveLength(2);
    });

    it('shows the clock face for an example card with a clock, labelled by hand positions', async () => {
      const { fixture, el } = setup([builtIn()]);
      await settle(fixture);

      const face = el.querySelector('[data-testid="built-in-example"] svg[role="img"]')!;
      expect(face.getAttribute('aria-label')).toBe(
        'Clock face. The hour hand points to 3, the minute hand to 6.',
      );
      expect(el.querySelector('[data-testid="built-in-example"]')?.textContent).not.toContain(
        'Hvad er klokken?',
      );
    });

    it('shows the example question as text when the card has no clock, and nothing for null', async () => {
      const flag = { key: 'flag:DE', question: '🇩🇪', answer: 'Tyskland', math: null, clock: null };
      const { fixture, el } = setup([
        builtIn({ id: 'b-c', builtInKey: 'countries:2', exampleCard: flag }),
        builtIn({ id: 'b-none', builtInKey: 'sight:1', exampleCard: null }),
      ]);
      await settle(fixture);

      const examples = el.querySelectorAll('[data-testid="built-in-example"]');
      expect(examples).toHaveLength(1);
      expect(examples[0]!.textContent).toContain('🇩🇪');
      expect(el.querySelector('[data-set-id="b-none"]')).not.toBeNull();
    });

    it('falls back to the stored name for an unknown built-in key', async () => {
      const { fixture, el } = setup([builtIn({ builtInKey: 'future:1', name: 'Fremtid' })]);
      await settle(fixture);

      expect(el.textContent).toContain('Fremtid');
    });

    it('treats an unknown kind as read-only', async () => {
      const { fixture, el } = setup([
        builtIn({
          id: 'x',
          kind: 'Future' as FlashCardSet['kind'],
          builtInKey: null,
          name: 'Mystery',
          exampleCard: null,
        }),
      ]);
      await settle(fixture);

      const item = el.querySelector('[data-set-id="x"]')!;
      expect(item.closest('[data-testid="built-in-sets"]')).not.toBeNull();
      expect(item.querySelectorAll('button')).toHaveLength(0);
      expect(item.textContent).toContain('Built-in');
    });

    it('never offers Built-in when creating a set', async () => {
      const { fixture, el } = setup([builtIn()]);
      await settle(fixture);
      button(el, 'New set').click();
      await settle(fixture);

      const radios = Array.from(el.querySelectorAll('[role="radio"]')).map((r) =>
        r.textContent?.trim(),
      );
      expect(radios).toContain('Maths');
      expect(radios).toContain('Text');
      expect(radios).not.toContain('Built-in');
    });

    it("does not count built-in sets as the guardian's own", async () => {
      const { fixture, el } = setup([builtIn()]);
      await settle(fixture);

      expect(el.textContent).toContain('No card sets yet.');
    });
  });
});

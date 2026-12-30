import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { Rule } from '../../../../core/house-rules.service';
import { DIALOG_FOCUSABLE } from '../../../../shared/focus-trap/focus-trap';
import { MAX_BODY_LENGTH, MAX_TITLE_LENGTH, RuleEditor, RuleEditorResult } from './rule-editor';

const RULE: Rule = {
  id: 'r1',
  title: 'Dinner',
  body: 'No phones',
  revision: 2,
  acknowledgementRevision: 2,
  lastEditedAt: '2026-10-01T10:00:00Z',
  acknowledgements: [],
  isPublished: true,
  draft: null,
};

const DRAFT_ONLY: Rule = {
  ...RULE,
  title: '',
  body: '',
  revision: 0,
  acknowledgementRevision: 0,
  isPublished: false,
  draft: {
    title: 'Sleepovers',
    body: 'Ask first',
    requiresReacknowledgement: true,
    editedAt: '2026-10-02T10:00:00Z',
  },
};

describe('RuleEditor', () => {
  async function setup(
    rule: Rule | null = null,
    inputs: { saving?: boolean; error?: string } = {},
  ) {
    await TestBed.configureTestingModule({ imports: [RuleEditor] }).compileComponents();

    const fixture: ComponentFixture<RuleEditor> = TestBed.createComponent(RuleEditor);
    fixture.componentRef.setInput('rule', rule);
    if (inputs.saving !== undefined) {
      fixture.componentRef.setInput('saving', inputs.saving);
    }
    fixture.componentRef.setInput('error', inputs.error ?? null);
    const saved = vi.fn<(result: RuleEditorResult) => void>();
    const closed = vi.fn();
    fixture.componentInstance.save.subscribe(saved);
    fixture.componentInstance.closed.subscribe(closed);
    fixture.detectChanges();
    await fixture.whenStable();

    return { fixture, compiled: fixture.nativeElement as HTMLElement, saved, closed };
  }

  function saveButton(compiled: HTMLElement): HTMLButtonElement {
    return compiled.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  }

  function type(fixture: ComponentFixture<RuleEditor>, selector: string, value: string): void {
    const element = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      selector,
    )!;
    element.value = value;
    element.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function submitForm(compiled: HTMLElement): void {
    compiled.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  }

  it('is a labelled modal dialog that starts on the title', async () => {
    const { compiled } = await setup();

    const dialog = compiled.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(compiled.querySelector('#rule-editor-title')?.textContent?.trim()).toBe('New rule');
    expect(document.activeElement?.id).toBe('rule-editor-title-input');
  });

  it('needs a title before it can save, and has no small-fix switch for a new rule', async () => {
    const { fixture, compiled, saved } = await setup();

    expect(saveButton(compiled).disabled).toBe(true);
    expect(compiled.querySelector('button[role="switch"]')).toBeNull();

    type(fixture, '#rule-editor-title-input', '   ');
    expect(saveButton(compiled).disabled).toBe(true);

    type(fixture, '#rule-editor-title-input', ' Shoes ');
    type(fixture, '#rule-editor-body', '**Off**');
    saveButton(compiled).click();

    expect(saved).toHaveBeenCalledWith({
      content: { title: 'Shoes', body: '**Off**' },
      requireReacknowledgement: true,
      publish: false,
    });
    expect(saveButton(compiled).textContent?.trim()).toBe('Save draft');
  });

  it('saves and publishes in one go', async () => {
    const { fixture, compiled, saved } = await setup();

    type(fixture, '#rule-editor-title-input', 'Shoes');
    [...compiled.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Save and publish')!
      .click();

    expect(saved).toHaveBeenCalledWith({
      content: { title: 'Shoes', body: '' },
      requireReacknowledgement: true,
      publish: true,
    });
  });

  it('edits a never-published rule from its draft, without the small-fix switch', async () => {
    const { compiled, saved } = await setup(DRAFT_ONLY);

    expect(compiled.querySelector<HTMLInputElement>('#rule-editor-title-input')!.value).toBe(
      'Sleepovers',
    );
    expect(compiled.querySelector<HTMLTextAreaElement>('#rule-editor-body')!.value).toBe(
      'Ask first',
    );
    expect(compiled.querySelector('button[role="switch"]')).toBeNull();

    saveButton(compiled).click();

    expect(saved).toHaveBeenCalledWith({
      content: { title: 'Sleepovers', body: 'Ask first' },
      requireReacknowledgement: true,
      publish: false,
    });
  });

  it('opens a published rule’s draft with its small-fix switch as saved', async () => {
    const { compiled, saved } = await setup({
      ...RULE,
      draft: {
        title: 'Dinner',
        body: 'No phones at all',
        requiresReacknowledgement: false,
        editedAt: '2026-10-02T10:00:00Z',
      },
    });

    expect(compiled.querySelector<HTMLTextAreaElement>('#rule-editor-body')!.value).toBe(
      'No phones at all',
    );
    expect(
      compiled
        .querySelector<HTMLButtonElement>('button[role="switch"]')!
        .getAttribute('aria-checked'),
    ).toBe('true');

    saveButton(compiled).click();

    expect(saved).toHaveBeenCalledWith({
      content: { title: 'Dinner', body: 'No phones at all' },
      requireReacknowledgement: false,
      publish: false,
    });
  });

  it('prefills an existing rule and sends a small fix without re-acknowledgement', async () => {
    const { fixture, compiled, saved } = await setup(RULE);

    expect(compiled.querySelector('#rule-editor-title')?.textContent?.trim()).toBe('Edit rule');
    expect(compiled.querySelector<HTMLInputElement>('#rule-editor-title-input')!.value).toBe(
      'Dinner',
    );
    expect(compiled.querySelector<HTMLTextAreaElement>('#rule-editor-body')!.value).toBe(
      'No phones',
    );

    compiled.querySelector<HTMLButtonElement>('button[role="switch"]')!.click();
    fixture.detectChanges();
    saveButton(compiled).click();

    expect(saved).toHaveBeenCalledWith({
      content: { title: 'Dinner', body: 'No phones' },
      requireReacknowledgement: false,
      publish: false,
    });
  });

  it('refuses a body over the limit', async () => {
    const { fixture, compiled } = await setup(RULE);

    type(fixture, '#rule-editor-body', 'x'.repeat(MAX_BODY_LENGTH + 1));

    expect(saveButton(compiled).disabled).toBe(true);
  });

  it('accepts a body of exactly the maximum length', async () => {
    const { fixture, compiled } = await setup(RULE);

    type(fixture, '#rule-editor-body', 'x'.repeat(MAX_BODY_LENGTH));

    expect(saveButton(compiled).disabled).toBe(false);
  });

  it('is not saving by default', async () => {
    const { fixture, compiled } = await setup();

    type(fixture, '#rule-editor-title-input', 'Shoes');

    expect(saveButton(compiled).disabled).toBe(false);
    expect(saveButton(compiled).textContent?.trim()).toBe('Save draft');
  });

  it('keeps Tab and Shift+Tab inside the dialog', async () => {
    const { compiled } = await setup(RULE);
    const controls = [
      ...compiled.querySelector('[role="dialog"]')!.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE),
    ];
    const first = controls.at(0)!;
    const last = controls.at(-1)!;
    expect(controls.length).toBeGreaterThan(1);
    expect(first).not.toBe(last);

    last.focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    document.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);

    first.focus();
    const shiftTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true });
    document.dispatchEvent(shiftTab);
    expect(shiftTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
  });

  it('accepts a title of exactly the maximum length and refuses one character more', async () => {
    const { fixture, compiled, saved } = await setup();

    type(fixture, '#rule-editor-title-input', 'x'.repeat(MAX_TITLE_LENGTH));
    expect(saveButton(compiled).disabled).toBe(false);
    saveButton(compiled).click();
    expect(saved).toHaveBeenCalledTimes(1);
    expect(saved.mock.calls[0][0].content.title).toBe('x'.repeat(MAX_TITLE_LENGTH));

    type(fixture, '#rule-editor-title-input', 'x'.repeat(MAX_TITLE_LENGTH + 1));
    expect(saveButton(compiled).disabled).toBe(true);
  });

  it('does not save from the form when the title is empty, but does once it is set', async () => {
    const { fixture, compiled, saved } = await setup();

    submitForm(compiled);
    expect(saved).not.toHaveBeenCalled();

    type(fixture, '#rule-editor-title-input', 'Shoes');
    submitForm(compiled);
    expect(saved).toHaveBeenCalledTimes(1);
    expect(saved.mock.calls[0][0].publish).toBe(false);
  });

  it('asks for re-acknowledgement for a published rule saved without the small-fix switch', async () => {
    const { compiled, saved } = await setup(RULE);

    saveButton(compiled).click();

    expect(saved.mock.calls[0][0].requireReacknowledgement).toBe(true);
  });

  it('asks for re-acknowledgement for an unpublished draft even when minorFix is set', async () => {
    const { compiled, saved } = await setup({
      ...DRAFT_ONLY,
      draft: { ...DRAFT_ONLY.draft!, requiresReacknowledgement: false },
    });

    saveButton(compiled).click();

    expect(saved.mock.calls[0][0].requireReacknowledgement).toBe(true);
  });

  it('closes on Escape and on Cancel, but not while saving', async () => {
    const { compiled, closed } = await setup();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    [...compiled.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Cancel')!
      .click();
    expect(closed).toHaveBeenCalledTimes(2);

    TestBed.resetTestingModule();
    const busy = await setup(null, { saving: true });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(busy.closed).not.toHaveBeenCalled();
    expect(saveButton(busy.compiled).textContent?.trim()).toBe('Saving…');
  });

  it('closes on a click on the pointer-only backdrop, but not while saving', async () => {
    const { compiled, closed } = await setup();
    const backdrop = compiled.querySelector<HTMLElement>('app-backdrop')!;

    expect(backdrop.getAttribute('aria-hidden')).toBe('true');
    backdrop.click();
    expect(closed).toHaveBeenCalledOnce();

    TestBed.resetTestingModule();
    const busy = await setup(null, { saving: true });
    busy.compiled.querySelector<HTMLElement>('app-backdrop')!.click();
    expect(busy.closed).not.toHaveBeenCalled();
  });

  it('shows the error it is given', async () => {
    const { compiled } = await setup(RULE, { error: 'houseRules.saveError' });

    expect(compiled.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Unable to save the rule.',
    );
  });
});

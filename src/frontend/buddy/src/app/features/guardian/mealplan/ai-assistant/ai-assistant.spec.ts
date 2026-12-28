import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AiAssistantService,
  AiProviderSettings,
  AiSessionView,
} from '../../../../core/ai-assistant.service';
import { ChildSummary, GuardiansService } from '../../../../core/guardians.service';
import { MealplanAiAssistant } from './ai-assistant';

describe('MealplanAiAssistant', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  function child(overrides: Partial<ChildSummary> = {}): ChildSummary {
    return {
      showVisualTimers: true,
      homeworkChunks: { focusMinutes: 15, breakMinutes: 5 },
      timerPreferences: {
        shape: 'Disc',
        size: 'Large',
        color: 'Routine',
        showMinutes: true,
        chime: true,
        chimeSound: 'Bell',
        chimeOnHome: false,
      },
      allowChime: true,
      id: 'child-1',
      name: { givenName: 'Alex', familyName: 'Doe' },
      guardianLinkId: 'link-1',
      kind: 'Parent',
      language: 'en',
      timeZoneId: 'UTC',
      ...overrides,
    };
  }

  function providerSettings(overrides: Partial<AiProviderSettings> = {}): AiProviderSettings {
    return {
      providers: [{ provider: 'Anthropic', last4: '1234', addedAt: '2026-08-01T00:00:00Z' }],
      activeProvider: 'Anthropic',
      dataSharingAcknowledgedAt: '2026-08-01T00:00:00Z',
      ...overrides,
    };
  }

  function session(overrides: Partial<AiSessionView> = {}): AiSessionView {
    return {
      id: 'session-1',
      from: '2026-08-01',
      to: '2026-08-03',
      requestedSlots: ['Dinner'],
      status: 'Drafting',
      transcript: [],
      draft: [],
      ratedOnly: false,
      servedWithin: 'Any',
      ...overrides,
    };
  }

  function notFound(): HttpErrorResponse {
    return new HttpErrorResponse({ status: 404, statusText: 'Not Found' });
  }

  function noMatchingMeals(): HttpErrorResponse {
    return new HttpErrorResponse({
      status: 400,
      error: { code: 'validation_error', details: { servedWithin: ['No meals match.'] } },
    });
  }

  interface Stubs {
    guardians?: Partial<GuardiansService>;
    aiAssistant?: Partial<AiAssistantService>;
  }

  async function setup(stubs: Stubs = {}) {
    const guardiansStub: Partial<GuardiansService> = {
      listMyChildren: vi.fn(async () => [child()]),
      ...stubs.guardians,
    };
    const aiAssistantStub: Partial<AiAssistantService> = {
      listProviders: vi.fn(async () => providerSettings()),
      getCurrentSession: vi.fn(async () => Promise.reject(notFound())),
      startSession: vi.fn(async () => session()),
      sendMessage: vi.fn(async () => session()),
      applyDraft: vi.fn(async () => session({ status: 'Applied' })),
      discardSession: vi.fn(async () => session({ status: 'Discarded' })),
      ...stubs.aiAssistant,
    };

    await TestBed.configureTestingModule({
      imports: [MealplanAiAssistant],
      providers: [
        provideRouter([]),
        { provide: GuardiansService, useValue: guardiansStub },
        { provide: AiAssistantService, useValue: aiAssistantStub },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(MealplanAiAssistant);

    return { fixture, guardians: guardiansStub, aiAssistant: aiAssistantStub };
  }

  async function settle(fixture: {
    detectChanges: () => void;
    whenStable: () => Promise<boolean>;
  }) {
    fixture.detectChanges();

    for (let i = 0; i < 10; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  }

  function findButtonByText(compiled: HTMLElement, text: string): HTMLButtonElement | undefined {
    return Array.from(compiled.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === text,
    );
  }

  async function typeInto(
    fixture: {
      detectChanges: () => void;
      whenStable: () => Promise<boolean>;
      nativeElement: unknown;
    },
    selector: string,
    value: string,
  ) {
    const element = (fixture.nativeElement as HTMLElement).querySelector<
      HTMLInputElement | HTMLTextAreaElement
    >(selector)!;
    element.value = value;
    element.dispatchEvent(new Event('input'));
    await settle(fixture);
  }

  function serverError(): HttpErrorResponse {
    return new HttpErrorResponse({ status: 500, statusText: 'Server Error' });
  }

  function draftSession(): AiSessionView {
    return session({
      draft: [{ date: '2026-08-01', slot: 'Dinner', mealId: 'meal-1', mealName: 'Tacos' }],
    });
  }

  it('shows a hint when the guardian has no linked children', async () => {
    const { fixture } = await setup({ guardians: { listMyChildren: vi.fn(async () => []) } });
    await settle(fixture);

    expect(fixture.nativeElement.textContent).toContain(
      'Link a child from Settings before using the AI assistant.',
    );
  });

  it('prompts to configure a provider before showing the start form', async () => {
    const { fixture } = await setup({
      aiAssistant: { listProviders: vi.fn(async () => providerSettings({ activeProvider: null })) },
    });
    await settle(fixture);

    const compiled: HTMLElement = fixture.nativeElement;
    expect(compiled.textContent).toContain(
      'Add an AI provider API key in Settings before starting a session.',
    );
    expect(compiled.querySelector('form')).toBeNull();
  });

  it('shows what is shared, instead of the start form, until data sharing is acknowledged', async () => {
    const acknowledgeDataSharing = vi.fn(async () =>
      providerSettings({ dataSharingAcknowledgedAt: '2026-08-02T00:00:00Z' }),
    );
    const { fixture } = await setup({
      aiAssistant: {
        listProviders: vi.fn(async () => providerSettings({ dataSharingAcknowledgedAt: null })),
        acknowledgeDataSharing,
      },
    });
    await settle(fixture);

    const compiled: HTMLElement = fixture.nativeElement;
    expect(compiled.textContent).toContain('What the assistant shares');
    expect(compiled.querySelector('form')).toBeNull();

    findButtonByText(compiled, 'I understand, continue')!.click();
    await settle(fixture);

    expect(acknowledgeDataSharing).toHaveBeenCalledWith('child-1');
    expect(compiled.textContent).not.toContain('What the assistant shares');
    expect(compiled.textContent).toContain('Start a new session');
  });

  it('shows the start form with a default slot selected when there is no current session', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled: HTMLElement = fixture.nativeElement;
    expect(compiled.textContent).toContain('Start a new session');
    expect(findButtonByText(compiled, 'Dinner')).toBeTruthy();
  });

  it('restores an in-progress session on load', async () => {
    const { fixture } = await setup({
      aiAssistant: { getCurrentSession: vi.fn(async () => session()) },
    });
    await settle(fixture);

    const compiled: HTMLElement = fixture.nativeElement;
    expect(compiled.textContent).toContain('Drafting');
    expect(compiled.querySelector('input[name="aiMessage"]')).toBeTruthy();
  });

  it('starts a session and shows the chat once at least one slot is selected', async () => {
    const { fixture, aiAssistant } = await setup();
    await settle(fixture);

    findButtonByText(fixture.nativeElement, 'Start planning')!.click();
    await settle(fixture);

    expect(aiAssistant.startSession).toHaveBeenCalledWith(
      'child-1',
      expect.objectContaining({ slots: ['Dinner'], mustIncludeMealIds: [], notes: '' }),
    );
    expect(fixture.nativeElement.textContent).toContain('Drafting');
  });

  it('moves the last day along with the first day, keeping the period length', async () => {
    const { fixture, aiAssistant } = await setup();
    await settle(fixture);

    const compiled: HTMLElement = fixture.nativeElement;
    const from = compiled.querySelector<HTMLInputElement>('#aiFrom')!;
    const to = compiled.querySelector<HTMLInputElement>('#aiTo')!;
    from.value = '2026-08-01';
    from.dispatchEvent(new Event('input'));
    to.value = '2026-08-03';
    to.dispatchEvent(new Event('input'));
    await settle(fixture);
    from.value = '2026-08-10';
    from.dispatchEvent(new Event('input'));
    await settle(fixture);

    expect(to.value).toBe('2026-08-12');
    findButtonByText(compiled, 'Start planning')!.click();
    await settle(fixture);
    expect(aiAssistant.startSession).toHaveBeenCalledWith(
      'child-1',
      expect.objectContaining({ from: '2026-08-10', to: '2026-08-12' }),
    );
  });

  it('sends the chosen meal filter and remembers it on this device', async () => {
    const { fixture, aiAssistant } = await setup();
    await settle(fixture);

    const compiled: HTMLElement = fixture.nativeElement;
    compiled.querySelector<HTMLButtonElement>('button[role="switch"]')!.click();
    findButtonByText(compiled, '60 days')!.click();
    await settle(fixture);
    findButtonByText(compiled, 'Start planning')!.click();
    await settle(fixture);

    expect(aiAssistant.startSession).toHaveBeenCalledWith(
      'child-1',
      expect.objectContaining({ ratedOnly: true, servedWithin: 'Last60Days' }),
    );
    expect(JSON.parse(localStorage.getItem('buddy_ai_meal_filter')!)).toEqual({
      ratedOnly: true,
      servedWithin: 'Last60Days',
    });
  });

  it('starts unfiltered by default', async () => {
    const { fixture, aiAssistant } = await setup();
    await settle(fixture);

    const compiled: HTMLElement = fixture.nativeElement;
    expect(compiled.querySelector('button[role="switch"]')!.getAttribute('aria-checked')).toBe(
      'false',
    );
    expect(findButtonByText(compiled, 'Any time')!.getAttribute('aria-checked')).toBe('true');

    findButtonByText(compiled, 'Start planning')!.click();
    await settle(fixture);

    expect(aiAssistant.startSession).toHaveBeenCalledWith(
      'child-1',
      expect.objectContaining({ ratedOnly: false, servedWithin: 'Any' }),
    );
  });

  it('pre-fills the filter last used on this device', async () => {
    localStorage.setItem(
      'buddy_ai_meal_filter',
      JSON.stringify({ ratedOnly: true, servedWithin: 'Last30Days' }),
    );
    const { fixture } = await setup();
    await settle(fixture);

    const compiled: HTMLElement = fixture.nativeElement;
    expect(compiled.querySelector('button[role="switch"]')!.getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(findButtonByText(compiled, '30 days')!.getAttribute('aria-checked')).toBe('true');
  });

  it('does not remember a filter whose session failed to start', async () => {
    const { fixture } = await setup({
      aiAssistant: {
        startSession: vi.fn(async () =>
          Promise.reject(new HttpErrorResponse({ status: 500, statusText: 'Server Error' })),
        ),
      },
    });
    await settle(fixture);

    const compiled: HTMLElement = fixture.nativeElement;
    findButtonByText(compiled, '90 days')!.click();
    await settle(fixture);
    findButtonByText(compiled, 'Start planning')!.click();
    await settle(fixture);

    expect(compiled.textContent).toContain(
      'Unable to start a session. Check that a provider is configured.',
    );
    expect(localStorage.getItem('buddy_ai_meal_filter')).toBeNull();
  });

  it('explains when the filter matches no meals', async () => {
    const { fixture } = await setup({
      aiAssistant: {
        startSession: vi.fn(async () => Promise.reject(noMatchingMeals())),
      },
    });
    await settle(fixture);

    findButtonByText(fixture.nativeElement, 'Start planning')!.click();
    await settle(fixture);

    expect(fixture.nativeElement.textContent).toContain(
      'No meals match this filter. Choose a longer period or include unrated meals.',
    );
  });

  it.each([
    [true, 'Last60Days', 'Using rated meals served in the 60 days before 2026-08-01.'],
    [false, 'Last30Days', 'Using meals served in the 30 days before 2026-08-01.'],
    [true, 'Any', 'Using only meals the children have rated.'],
  ] as const)(
    'summarises the session filter (ratedOnly=%s, servedWithin=%s)',
    async (ratedOnly, servedWithin, expected) => {
      const { fixture } = await setup({
        aiAssistant: {
          getCurrentSession: vi.fn(async () => session({ ratedOnly, servedWithin })),
        },
      });
      await settle(fixture);

      expect(fixture.nativeElement.textContent).toContain(expected);
    },
  );

  it('shows no filter summary for an unfiltered session', async () => {
    const { fixture } = await setup({
      aiAssistant: { getCurrentSession: vi.fn(async () => session()) },
    });
    await settle(fixture);

    expect(fixture.nativeElement.textContent).not.toContain('Using ');
  });

  it('explains when the session filter no longer matches any meal', async () => {
    const { fixture } = await setup({
      aiAssistant: {
        getCurrentSession: vi.fn(async () => session({ servedWithin: 'Last30Days' })),
        sendMessage: vi.fn(async () => Promise.reject(noMatchingMeals())),
      },
    });
    await settle(fixture);

    const compiled: HTMLElement = fixture.nativeElement;
    const input = compiled.querySelector<HTMLInputElement>('input[name="aiMessage"]')!;
    input.value = 'Plan dinners.';
    input.dispatchEvent(new Event('input'));
    await settle(fixture);
    findButtonByText(compiled, 'Send')!.click();
    await settle(fixture);

    expect(compiled.textContent).toContain(
      "No meals match this session's filter any more. Start a new session.",
    );
  });

  it('does not start a session when no slot is selected', async () => {
    const { fixture, aiAssistant } = await setup();
    await settle(fixture);

    const compiled: HTMLElement = fixture.nativeElement;
    findButtonByText(compiled, 'Dinner')!.click(); // deselect the default slot
    await settle(fixture);

    expect(findButtonByText(compiled, 'Start planning')!.disabled).toBe(true);
    expect(aiAssistant.startSession).not.toHaveBeenCalled();
  });

  it('sends a message and appends the reply to the transcript', async () => {
    const { fixture, aiAssistant } = await setup({
      aiAssistant: {
        getCurrentSession: vi.fn(async () => session()),
        sendMessage: vi.fn(async () =>
          session({
            transcript: [
              { role: 'User', text: 'Plan five dinners.', occurredAt: '2026-08-01T00:00:00Z' },
            ],
          }),
        ),
      },
    });
    await settle(fixture);

    const compiled: HTMLElement = fixture.nativeElement;
    const input = compiled.querySelector<HTMLInputElement>('input[name="aiMessage"]')!;
    input.value = 'Plan five dinners.';
    input.dispatchEvent(new Event('input'));
    await settle(fixture);

    findButtonByText(compiled, 'Send')!.click();
    await settle(fixture);

    expect(aiAssistant.sendMessage).toHaveBeenCalledWith('child-1', 'Plan five dinners.');
    expect(compiled.textContent).toContain('Plan five dinners.');
  });

  it('scrolls the transcript to the newest message when the reply arrives', async () => {
    const userMessage = {
      role: 'User' as const,
      text: 'Plan five dinners.',
      occurredAt: '2026-08-01T00:00:00Z',
    };
    const { fixture } = await setup({
      aiAssistant: {
        getCurrentSession: vi.fn(async () => session()),
        sendMessage: vi.fn(async () =>
          session({
            transcript: [
              userMessage,
              { role: 'Assistant', text: 'Here is your plan.', occurredAt: '2026-08-01T00:00:01Z' },
            ],
          }),
        ),
      },
    });
    await settle(fixture);

    const compiled: HTMLElement = fixture.nativeElement;
    // jsdom does no layout, so give the log a height to scroll to.
    const log = compiled.querySelector<HTMLElement>('[role="log"]')!;
    Object.defineProperty(log, 'scrollHeight', { configurable: true, value: 640 });
    Object.defineProperty(log, 'scrollTop', { configurable: true, writable: true, value: 0 });

    const input = compiled.querySelector<HTMLInputElement>('input[name="aiMessage"]')!;
    input.value = 'Plan five dinners.';
    input.dispatchEvent(new Event('input'));
    await settle(fixture);
    expect(log.scrollTop).toBe(0);

    findButtonByText(compiled, 'Send')!.click();
    await settle(fixture);

    expect(compiled.textContent).toContain('Here is your plan.');
    expect(log.scrollTop).toBe(640);
  });

  it('applies the draft and shows the applied outcome with a way to start over', async () => {
    const { fixture, aiAssistant } = await setup({
      aiAssistant: {
        getCurrentSession: vi.fn(async () =>
          session({
            draft: [{ date: '2026-08-01', slot: 'Dinner', mealId: 'meal-1', mealName: 'Tacos' }],
          }),
        ),
      },
    });
    await settle(fixture);

    const compiled: HTMLElement = fixture.nativeElement;
    expect(compiled.textContent).toContain('Tacos');

    findButtonByText(compiled, 'Apply to my meal plan')!.click();
    await settle(fixture);

    expect(aiAssistant.applyDraft).toHaveBeenCalledWith('child-1');
    expect(compiled.textContent).toContain('Applied to your meal plan');

    findButtonByText(compiled, 'Start a new session')!.click();
    await settle(fixture);

    expect(compiled.textContent).toContain('Start a new session');
    expect(compiled.querySelector('form')).toBeTruthy();
  });

  it('discards the session after confirming', async () => {
    const { fixture, aiAssistant } = await setup({
      aiAssistant: { getCurrentSession: vi.fn(async () => session()) },
    });
    await settle(fixture);

    const compiled: HTMLElement = fixture.nativeElement;
    findButtonByText(compiled, 'Discard')!.click();
    await settle(fixture);

    expect(compiled.textContent).toContain('Discard this session? This cannot be undone.');

    findButtonByText(compiled, 'Confirm')!.click();
    await settle(fixture);

    expect(aiAssistant.discardSession).toHaveBeenCalledWith('child-1');
    expect(compiled.textContent).toContain('Discarded');
  });

  describe('slot labels and selection', () => {
    it.each([['Breakfast'], ['Lunch'], ['Dinner'], ['Snack']])(
      'labels the %s slot button',
      async (label) => {
        const { fixture } = await setup();
        await settle(fixture);

        expect(findButtonByText(fixture.nativeElement, label)).toBeTruthy();
      },
    );

    it('starts with the selected slots in selection order', async () => {
      const { fixture, aiAssistant } = await setup();
      await settle(fixture);

      const compiled: HTMLElement = fixture.nativeElement;
      findButtonByText(compiled, 'Lunch')!.click();
      await settle(fixture);
      findButtonByText(compiled, 'Start planning')!.click();
      await settle(fixture);

      expect(aiAssistant.startSession).toHaveBeenCalledWith(
        'child-1',
        expect.objectContaining({ slots: ['Dinner', 'Lunch'] }),
      );
    });

    it('drops a slot that was selected and then deselected again', async () => {
      const { fixture, aiAssistant } = await setup();
      await settle(fixture);

      const compiled: HTMLElement = fixture.nativeElement;
      findButtonByText(compiled, 'Lunch')!.click();
      await settle(fixture);
      findButtonByText(compiled, 'Lunch')!.click();
      await settle(fixture);
      findButtonByText(compiled, 'Start planning')!.click();
      await settle(fixture);

      expect(aiAssistant.startSession).toHaveBeenCalledWith(
        'child-1',
        expect.objectContaining({ slots: ['Dinner'] }),
      );
    });

    it('does not start a session when the form is submitted without a slot', async () => {
      const { fixture, aiAssistant } = await setup();
      await settle(fixture);

      const compiled: HTMLElement = fixture.nativeElement;
      findButtonByText(compiled, 'Dinner')!.click();
      await settle(fixture);
      compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(aiAssistant.startSession).not.toHaveBeenCalled();
    });
  });

  describe('default period', () => {
    afterEach(() => vi.useRealTimers());

    it('spans today and the six days after it, across a month boundary', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-01-29T12:00:00Z'));
      const { fixture, aiAssistant } = await setup();
      await settle(fixture);

      const compiled: HTMLElement = fixture.nativeElement;
      expect(compiled.querySelector<HTMLInputElement>('#aiFrom')!.value).toBe('2026-01-29');
      expect(compiled.querySelector<HTMLInputElement>('#aiTo')!.value).toBe('2026-02-04');

      findButtonByText(compiled, 'Start planning')!.click();
      await settle(fixture);

      expect(aiAssistant.startSession).toHaveBeenCalledWith(
        'child-1',
        expect.objectContaining({ from: '2026-01-29', to: '2026-02-04' }),
      );
    });
  });

  describe('trimming and message input', () => {
    it('trims the notes before starting a session', async () => {
      const { fixture, aiAssistant } = await setup();
      await settle(fixture);

      await typeInto(fixture, '#aiNotes', '  no nuts  ');
      findButtonByText(fixture.nativeElement, 'Start planning')!.click();
      await settle(fixture);

      expect(aiAssistant.startSession).toHaveBeenCalledWith(
        'child-1',
        expect.objectContaining({ notes: 'no nuts' }),
      );
    });

    it('trims the message before sending it', async () => {
      const { fixture, aiAssistant } = await setup({
        aiAssistant: { getCurrentSession: vi.fn(async () => session()) },
      });
      await settle(fixture);

      await typeInto(fixture, 'input[name="aiMessage"]', '  Plan dinners.  ');
      findButtonByText(fixture.nativeElement, 'Send')!.click();
      await settle(fixture);

      expect(aiAssistant.sendMessage).toHaveBeenCalledWith('child-1', 'Plan dinners.');
    });

    it('does not send a whitespace-only message', async () => {
      const { fixture, aiAssistant } = await setup({
        aiAssistant: { getCurrentSession: vi.fn(async () => session()) },
      });
      await settle(fixture);

      await typeInto(fixture, 'input[name="aiMessage"]', '   ');

      expect(findButtonByText(fixture.nativeElement, 'Send')!.disabled).toBe(true);
      expect(aiAssistant.sendMessage).not.toHaveBeenCalled();
    });

    it('starts with an empty message box and a disabled Send button', async () => {
      const { fixture } = await setup({
        aiAssistant: { getCurrentSession: vi.fn(async () => session()) },
      });
      await settle(fixture);

      const compiled: HTMLElement = fixture.nativeElement;
      expect(compiled.querySelector<HTMLInputElement>('input[name="aiMessage"]')!.value).toBe('');
      expect(findButtonByText(compiled, 'Send')!.disabled).toBe(true);
    });

    it('empties the message box after a message was sent', async () => {
      const { fixture } = await setup({
        aiAssistant: { getCurrentSession: vi.fn(async () => session()) },
      });
      await settle(fixture);

      const compiled: HTMLElement = fixture.nativeElement;
      await typeInto(fixture, 'input[name="aiMessage"]', 'Plan dinners.');
      findButtonByText(compiled, 'Send')!.click();
      await settle(fixture);

      expect(compiled.querySelector<HTMLInputElement>('input[name="aiMessage"]')!.value).toBe('');
    });
  });

  describe('error messages', () => {
    const startError = 'Unable to start a session. Check that a provider is configured.';
    const startNoMatch =
      'No meals match this filter. Choose a longer period or include unrated meals.';
    const sendError = 'Unable to send that message. Please try again.';
    const sendNoMatch = "No meals match this session's filter any more. Start a new session.";

    const failures = [
      [
        'a 500 that carries servedWithin details',
        () =>
          new HttpErrorResponse({
            status: 500,
            error: { details: { servedWithin: ['No meals match.'] } },
          }),
      ],
      [
        'a 400 without servedWithin details',
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { code: 'validation_error', details: { notes: ['Too long.'] } },
          }),
      ],
      ['a 400 with a null body', () => new HttpErrorResponse({ status: 400, error: null })],
    ] as const;

    it.each(failures)('shows the generic start error for %s', async (_name, failure) => {
      const { fixture } = await setup({
        aiAssistant: { startSession: vi.fn(async () => Promise.reject(failure())) },
      });
      await settle(fixture);

      findButtonByText(fixture.nativeElement, 'Start planning')!.click();
      await settle(fixture);

      expect(fixture.nativeElement.textContent).toContain(startError);
      expect(fixture.nativeElement.textContent).not.toContain(startNoMatch);
    });

    it.each(failures)('shows the generic send error for %s', async (_name, failure) => {
      const { fixture } = await setup({
        aiAssistant: {
          getCurrentSession: vi.fn(async () => session()),
          sendMessage: vi.fn(async () => Promise.reject(failure())),
        },
      });
      await settle(fixture);

      await typeInto(fixture, 'input[name="aiMessage"]', 'Plan dinners.');
      findButtonByText(fixture.nativeElement, 'Send')!.click();
      await settle(fixture);

      expect(fixture.nativeElement.textContent).toContain(sendError);
      expect(fixture.nativeElement.textContent).not.toContain(sendNoMatch);
    });

    it('shows the send error when sending fails', async () => {
      const { fixture } = await setup({
        aiAssistant: {
          getCurrentSession: vi.fn(async () => session()),
          sendMessage: vi.fn(async () => Promise.reject(serverError())),
        },
      });
      await settle(fixture);

      await typeInto(fixture, 'input[name="aiMessage"]', 'Plan dinners.');
      findButtonByText(fixture.nativeElement, 'Send')!.click();
      await settle(fixture);

      expect(fixture.nativeElement.textContent).toContain(sendError);
    });

    it('shows the apply error when applying fails', async () => {
      const { fixture } = await setup({
        aiAssistant: {
          getCurrentSession: vi.fn(async () => draftSession()),
          applyDraft: vi.fn(async () => Promise.reject(serverError())),
        },
      });
      await settle(fixture);

      findButtonByText(fixture.nativeElement, 'Apply to my meal plan')!.click();
      await settle(fixture);

      expect(fixture.nativeElement.textContent).toContain('Unable to apply this draft.');
      expect(fixture.nativeElement.textContent).not.toContain('Unable to discard this session.');
    });

    it('shows the discard error when discarding fails', async () => {
      const { fixture } = await setup({
        aiAssistant: {
          getCurrentSession: vi.fn(async () => session()),
          discardSession: vi.fn(async () => Promise.reject(serverError())),
        },
      });
      await settle(fixture);

      const compiled: HTMLElement = fixture.nativeElement;
      findButtonByText(compiled, 'Discard')!.click();
      await settle(fixture);
      findButtonByText(compiled, 'Confirm')!.click();
      await settle(fixture);

      expect(compiled.textContent).toContain('Unable to discard this session.');
      expect(compiled.textContent).not.toContain('Unable to apply this draft.');
    });
  });

  describe('discard flow', () => {
    it('returns to the Discard button when the confirmation is cancelled', async () => {
      const { fixture, aiAssistant } = await setup({
        aiAssistant: { getCurrentSession: vi.fn(async () => session()) },
      });
      await settle(fixture);

      const compiled: HTMLElement = fixture.nativeElement;
      findButtonByText(compiled, 'Discard')!.click();
      await settle(fixture);
      expect(findButtonByText(compiled, 'Discard')).toBeUndefined();

      findButtonByText(compiled, 'Cancel')!.click();
      await settle(fixture);

      expect(compiled.textContent).not.toContain('Discard this session? This cannot be undone.');
      expect(findButtonByText(compiled, 'Confirm')).toBeUndefined();
      expect(findButtonByText(compiled, 'Discard')).toBeTruthy();
      expect(aiAssistant.discardSession).not.toHaveBeenCalled();
    });

    it('clears an earlier discard error when the discard is requested again', async () => {
      const { fixture } = await setup({
        aiAssistant: {
          getCurrentSession: vi.fn(async () => session()),
          discardSession: vi.fn(async () => Promise.reject(serverError())),
        },
      });
      await settle(fixture);

      const compiled: HTMLElement = fixture.nativeElement;
      findButtonByText(compiled, 'Discard')!.click();
      await settle(fixture);
      findButtonByText(compiled, 'Confirm')!.click();
      await settle(fixture);
      expect(compiled.textContent).toContain('Unable to discard this session.');

      findButtonByText(compiled, 'Cancel')!.click();
      await settle(fixture);
      findButtonByText(compiled, 'Discard')!.click();
      await settle(fixture);

      expect(compiled.textContent).toContain('Discard this session? This cannot be undone.');
      expect(compiled.textContent).not.toContain('Unable to discard this session.');
    });

    it('does not carry the confirmation over into the next session', async () => {
      const { fixture } = await setup({
        aiAssistant: { getCurrentSession: vi.fn(async () => session()) },
      });
      await settle(fixture);

      const compiled: HTMLElement = fixture.nativeElement;
      findButtonByText(compiled, 'Discard')!.click();
      await settle(fixture);
      findButtonByText(compiled, 'Confirm')!.click();
      await settle(fixture);
      findButtonByText(compiled, 'Start a new session')!.click();
      await settle(fixture);
      findButtonByText(compiled, 'Start planning')!.click();
      await settle(fixture);

      expect(compiled.textContent).toContain('Drafting');
      expect(findButtonByText(compiled, 'Discard')).toBeTruthy();
      expect(compiled.textContent).not.toContain('Discard this session? This cannot be undone.');
    });
  });

  describe('restoring a session', () => {
    it('shows the start form when the current session is no longer drafting', async () => {
      const { fixture } = await setup({
        aiAssistant: { getCurrentSession: vi.fn(async () => session({ status: 'Applied' })) },
      });
      await settle(fixture);

      const compiled: HTMLElement = fixture.nativeElement;
      expect(compiled.textContent).toContain('Start a new session');
      expect(compiled.querySelector('input[name="aiMessage"]')).toBeNull();
    });

    it.each([
      ['a 500 response', () => serverError()],
      ['a plain error', () => new Error('network down')],
    ] as const)('shows the load error after %s', async (_name, failure) => {
      const { fixture } = await setup({
        aiAssistant: { getCurrentSession: vi.fn(async () => Promise.reject(failure())) },
      });
      await settle(fixture);

      const compiled: HTMLElement = fixture.nativeElement;
      expect(compiled.textContent).toContain('Unable to load the AI assistant.');
      expect(compiled.querySelector('form')).toBeNull();
    });
  });
});

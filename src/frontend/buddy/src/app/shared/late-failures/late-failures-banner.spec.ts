import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { TranslationService } from '../../core/i18n/translation.service';
import { LateFailures } from './late-failures';
import { LateFailuresBanner } from './late-failures-banner';

// An existing string with a {name} parameter: "{name} was created."
const KEY = 'admin.manageChildren.createdMessage';
const OTHER_KEY = 'admin.manageChildren.addError';

const children = [
  { id: 'a', name: { givenName: 'Alma' } },
  { id: 'b', name: { givenName: 'Bo' } },
  { id: 'c', name: { givenName: 'Cis' } },
];

async function setup() {
  await TestBed.configureTestingModule({
    imports: [LateFailuresBanner],
    providers: [LateFailures],
  }).compileComponents();

  const store = TestBed.inject(LateFailures);
  const fixture = TestBed.createComponent(LateFailuresBanner);
  fixture.componentRef.setInput('children', children);
  fixture.componentRef.setInput('childId', 'b');
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const alerts = () => Array.from(host.querySelectorAll('[role="alert"]'));

  return { fixture, store, host, alerts };
}

describe('LateFailuresBanner', () => {
  it('renders nothing without entries', async () => {
    const { alerts } = await setup();

    expect(alerts()).toHaveLength(0);
  });

  it('shows the failed child’s name from children, one alert per entry', async () => {
    const { fixture, store, alerts } = await setup();

    store.report('a', KEY);
    store.report('c', KEY);
    fixture.detectChanges();

    expect(alerts().map((e) => e.querySelector('p')?.textContent?.trim())).toEqual([
      'Alma was created.',
      'Cis was created.',
    ]);
  });

  it('uses an empty name when the child is not in the list, and still shows the entry', async () => {
    const { fixture, store, alerts } = await setup();

    store.report('zzz', KEY);
    fixture.detectChanges();

    expect(alerts()).toHaveLength(1);
    expect(alerts()[0].querySelector('p')?.textContent?.trim()).toBe('was created.');
  });

  it('is left out of a printed page, which may be about another child', async () => {
    const { fixture, store, alerts } = await setup();
    store.report('a', KEY);
    fixture.detectChanges();

    expect(alerts()[0].classList).toContain('print:hidden');
  });

  it('has a native dismiss button with a translated label', async () => {
    const { fixture, store, alerts } = await setup();
    store.report('a', KEY);
    fixture.detectChanges();

    const button = alerts()[0].querySelector('button')!;

    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('aria-label')).toBe('Dismiss');
  });

  it('labels the button in Danish', async () => {
    const { fixture, store, alerts } = await setup();
    await TestBed.inject(TranslationService).setLanguage('da');
    store.report('a', KEY);
    fixture.detectChanges();

    expect(alerts()[0].querySelector('button')!.getAttribute('aria-label')).toBe('Luk');
  });

  it('dismisses only its own entry', async () => {
    const { fixture, store, alerts } = await setup();
    store.report('a', KEY);
    store.report('a', OTHER_KEY);
    store.report('c', KEY);
    fixture.detectChanges();

    alerts()[0].querySelector('button')!.click();
    fixture.detectChanges();

    expect(store.entries()).toEqual([
      { childId: 'a', messageKey: OTHER_KEY },
      { childId: 'c', messageKey: KEY },
    ]);
    expect(alerts()).toHaveLength(2);
  });

  it('drops the entries of a child when that child is selected, and keeps the others', async () => {
    const { fixture, store, alerts } = await setup();
    store.report('a', KEY);
    store.report('a', OTHER_KEY);
    store.report('c', KEY);
    fixture.detectChanges();

    fixture.componentRef.setInput('childId', 'a');
    fixture.detectChanges();

    expect(store.entries()).toEqual([{ childId: 'c', messageKey: KEY }]);
    expect(alerts()).toHaveLength(1);
  });

  it('keeps the entries across an unrelated re-render', async () => {
    const { fixture, store, alerts } = await setup();
    store.report('a', KEY);
    fixture.detectChanges();

    fixture.componentRef.setInput('children', [...children]);
    fixture.detectChanges();
    fixture.detectChanges();

    expect(alerts()).toHaveLength(1);
    expect(store.entries()).toHaveLength(1);
  });

  it('does not drop other children’s entries on first render or when children load', async () => {
    await TestBed.configureTestingModule({
      imports: [LateFailuresBanner],
      providers: [LateFailures],
    }).compileComponents();
    const store = TestBed.inject(LateFailures);
    store.report('a', KEY);
    store.report('b', KEY);
    const fixture = TestBed.createComponent(LateFailuresBanner);
    fixture.componentRef.setInput('childId', 'b');
    fixture.detectChanges();

    expect(store.entries()).toEqual([{ childId: 'a', messageKey: KEY }]);

    fixture.componentRef.setInput('children', children);
    fixture.detectChanges();

    expect(store.entries()).toEqual([{ childId: 'a', messageKey: KEY }]);
  });

  it('does not clear anything before a child is selected', async () => {
    await TestBed.configureTestingModule({
      imports: [LateFailuresBanner],
      providers: [LateFailures],
    }).compileComponents();
    const store = TestBed.inject(LateFailures);
    store.report('a', KEY);
    const fixture = TestBed.createComponent(LateFailuresBanner);
    fixture.detectChanges();

    expect(store.entries()).toHaveLength(1);
  });

  it('throws when the page provides no LateFailures', async () => {
    await TestBed.configureTestingModule({ imports: [LateFailuresBanner] }).compileComponents();

    expect(() => TestBed.createComponent(LateFailuresBanner)).toThrow();
  });
});

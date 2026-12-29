import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { LateFailures } from './late-failures';

function setup() {
  TestBed.configureTestingModule({ providers: [LateFailures] });
  return TestBed.inject(LateFailures);
}

describe('LateFailures', () => {
  it('starts empty', () => {
    expect(setup().entries()).toEqual([]);
  });

  it('adds a report', () => {
    const store = setup();

    store.report('a', 'x.late');

    expect(store.entries()).toEqual([{ childId: 'a', messageKey: 'x.late' }]);
  });

  it('does not stack a repeat for the same child and key', () => {
    const store = setup();

    store.report('a', 'x.late');
    const before = store.entries();
    store.report('a', 'x.late');

    expect(store.entries()).toHaveLength(1);
    expect(store.entries()).toBe(before);
  });

  it('keeps different children and different keys side by side', () => {
    const store = setup();

    store.report('a', 'x.late');
    store.report('b', 'x.late');
    store.report('a', 'y.late');

    expect(store.entries()).toEqual([
      { childId: 'a', messageKey: 'x.late' },
      { childId: 'b', messageKey: 'x.late' },
      { childId: 'a', messageKey: 'y.late' },
    ]);
  });

  it('replaces the array instead of mutating it', () => {
    const store = setup();
    store.report('a', 'x.late');
    const before = store.entries();

    store.report('b', 'x.late');

    expect(store.entries()).not.toBe(before);
    expect(before).toHaveLength(1);
  });

  it('dismisses only the given entry', () => {
    const store = setup();
    store.report('a', 'x.late');
    store.report('a', 'y.late');
    store.report('b', 'x.late');

    store.dismiss({ childId: 'a', messageKey: 'x.late' });

    expect(store.entries()).toEqual([
      { childId: 'a', messageKey: 'y.late' },
      { childId: 'b', messageKey: 'x.late' },
    ]);
  });

  it('dismissing an unknown entry changes nothing', () => {
    const store = setup();
    store.report('a', 'x.late');
    const before = store.entries();

    store.dismiss({ childId: 'a', messageKey: 'nope' });

    expect(store.entries()).toBe(before);
  });

  it('clearFor removes only that child’s entries', () => {
    const store = setup();
    store.report('a', 'x.late');
    store.report('a', 'y.late');
    store.report('b', 'x.late');

    store.clearFor('a');

    expect(store.entries()).toEqual([{ childId: 'b', messageKey: 'x.late' }]);
  });

  it('clearFor(undefined) is a no-op', () => {
    const store = setup();
    store.report('a', 'x.late');
    const before = store.entries();

    store.clearFor(undefined);

    expect(store.entries()).toBe(before);
  });

  it('clearFor with nothing to drop leaves the same array', () => {
    const store = setup();
    store.report('a', 'x.late');
    const before = store.entries();

    store.clearFor('zzz');

    expect(store.entries()).toBe(before);
  });

  it('reports a dismissed failure again', () => {
    const store = setup();
    store.report('a', 'x.late');
    store.dismiss({ childId: 'a', messageKey: 'x.late' });

    store.report('a', 'x.late');

    expect(store.entries()).toEqual([{ childId: 'a', messageKey: 'x.late' }]);
  });

  it('is not available without a provider', () => {
    TestBed.configureTestingModule({});

    expect(() => TestBed.inject(LateFailures)).toThrow();
  });
});

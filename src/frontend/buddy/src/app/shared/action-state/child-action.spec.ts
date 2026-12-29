import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';

import { createChildAction } from './child-action';

function setup() {
  const child = signal('a');
  const action = createChildAction<string>(() => child());
  return { child, action };
}

function deferred() {
  let resolve: () => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('createChildAction', () => {
  it('starts idle', () => {
    const { action } = setup();

    expect(action.state()).toEqual({ status: 'idle' });
    expect(action.busy()).toBe(false);
  });

  it('shows a failure for A as idle for B, and again on A when switching back', async () => {
    const { child, action } = setup();

    await action.run('x', () => Promise.reject(new Error('boom')), 'x.error');
    expect(action.state()).toEqual({ status: 'error', id: 'x', message: 'x.error' });

    child.set('b');
    expect(action.state()).toEqual({ status: 'idle' });

    child.set('a');
    expect(action.state()).toEqual({ status: 'error', id: 'x', message: 'x.error' });
  });

  it('keeps a failure on the child it started for when the child changes before it fails', async () => {
    const { child, action } = setup();
    const work = deferred();

    const running = action.run('x', () => work.promise, 'x.error');
    child.set('b');
    work.reject(new Error('boom'));
    await running;

    expect(action.state()).toEqual({ status: 'idle' });

    child.set('a');
    expect(action.state()).toEqual({ status: 'error', id: 'x', message: 'x.error' });
  });

  it("shows B's own error on B only", async () => {
    const { child, action } = setup();
    child.set('b');

    await action.run('y', () => Promise.reject(new Error('boom')), 'y.error');
    expect(action.state()).toEqual({ status: 'error', id: 'y', message: 'y.error' });

    child.set('a');
    expect(action.state()).toEqual({ status: 'idle' });
  });

  it('does not leak busy or isBusy to another child', () => {
    const { child, action } = setup();
    const work = deferred();

    void action.run('x', () => work.promise, 'x.error');

    expect(action.busy()).toBe(true);
    expect(action.isBusy('x')).toBe(true);
    expect(action.isBusy('z')).toBe(false);

    child.set('b');

    expect(action.busy()).toBe(false);
    expect(action.isBusy('x')).toBe(false);
    expect(action.state()).toEqual({ status: 'idle' });
  });

  it('resolves run() to whether the work succeeded', async () => {
    const { action } = setup();

    await expect(action.run('x', () => Promise.resolve(), 'x.error')).resolves.toBe(true);
    await expect(action.run('x', () => Promise.reject(new Error('no')), 'x.error')).resolves.toBe(
      false,
    );
  });

  it('derives the message from the thrown error when given a function', async () => {
    const { action } = setup();

    await action.run(
      'x',
      () => Promise.reject(new Error('Bad key')),
      (error) => (error instanceof Error ? error.message : 'x.error'),
    );

    expect(action.state()).toEqual({ status: 'error', id: 'x', message: 'Bad key' });
  });

  it('resolves run() with the outcome of its own child when the child goes A to B to A', async () => {
    const { child, action } = setup();
    const work = deferred();

    const running = action.run('x', () => work.promise, 'x.error');
    child.set('b');
    child.set('a');
    work.resolve();

    await expect(running).resolves.toBe(true);
    expect(action.state()).toEqual({ status: 'idle' });
  });

  it('binds fail() to the child selected when it is called', () => {
    const { child, action } = setup();

    action.fail('x', 'x.invalid');
    child.set('b');

    expect(action.state()).toEqual({ status: 'idle' });

    action.fail('y', 'y.invalid');
    expect(action.state()).toEqual({ status: 'error', id: 'y', message: 'y.invalid' });

    child.set('a');
    expect(action.state()).toEqual({ status: 'error', id: 'x', message: 'x.invalid' });
  });

  it('resets only the selected child', () => {
    const { child, action } = setup();
    action.fail('x', 'x.invalid');
    child.set('b');
    action.fail('y', 'y.invalid');

    action.reset();

    expect(action.state()).toEqual({ status: 'idle' });
    child.set('a');
    expect(action.state()).toEqual({ status: 'error', id: 'x', message: 'x.invalid' });
  });

  it('clears only the selected child error, and leaves a pending run busy', () => {
    const { child, action } = setup();
    action.fail('x', 'x.invalid');
    child.set('b');
    action.fail('y', 'y.invalid');

    action.clearError();

    expect(action.state()).toEqual({ status: 'idle' });
    child.set('a');
    expect(action.state()).toEqual({ status: 'error', id: 'x', message: 'x.invalid' });

    const work = deferred();
    child.set('c');
    void action.run('z', () => work.promise, 'z.error');
    action.clearError();
    expect(action.state()).toEqual({ status: 'busy', id: 'z' });
  });

  it("leaves B's error alone when a late success for A arrives", async () => {
    const { child, action } = setup();
    const work = deferred();

    const running = action.run('x', () => work.promise, 'x.error');
    child.set('b');
    action.fail('y', 'y.invalid');
    work.resolve();
    await running;

    expect(action.state()).toEqual({ status: 'error', id: 'y', message: 'y.invalid' });
  });

  it('creates no error or busy state by reading a child that was never used', () => {
    const { child, action } = setup();

    child.set('never-used');

    expect(action.state()).toEqual({ status: 'idle' });
    expect(action.busy()).toBe(false);
    expect(action.isBusy('x')).toBe(false);

    child.set('a');
    expect(action.state()).toEqual({ status: 'idle' });
  });

  it('keeps a failure when an older run of the same child succeeds after it', async () => {
    const { action } = setup();
    const older = deferred();
    const newer = deferred();

    const first = action.run('x', () => older.promise, 'x.error');
    const second = action.run('y', () => newer.promise, 'y.error');
    newer.reject(new Error('boom'));
    await second;
    older.resolve();
    await first;

    expect(action.state()).toEqual({ status: 'error', id: 'y', message: 'y.error' });
  });

  it('clears the failure of a child with a new run, and only for that child', async () => {
    const { child, action } = setup();
    action.fail('x', 'x.invalid');
    child.set('b');
    action.fail('y', 'y.invalid');

    child.set('a');
    const work = deferred();
    const running = action.run('x', () => work.promise, 'x.error');

    expect(action.state()).toEqual({ status: 'busy', id: 'x' });
    child.set('b');
    expect(action.state()).toEqual({ status: 'error', id: 'y', message: 'y.invalid' });

    work.resolve();
    await running;
    expect(action.state()).toEqual({ status: 'error', id: 'y', message: 'y.invalid' });
    child.set('a');
    expect(action.state()).toEqual({ status: 'idle' });
  });

  it('is busy for A and not B when back on A while the run is pending', () => {
    const { child, action } = setup();
    const work = deferred();

    void action.run('x', () => work.promise, 'x.error');
    child.set('b');
    expect(action.busy()).toBe(false);

    child.set('a');
    expect(action.busy()).toBe(true);
    expect(action.isBusy('x')).toBe(true);

    child.set('b');
    expect(action.isBusy('x')).toBe(false);
  });

  it('reuses the action of an existing child and creates one for a new child', async () => {
    const { child, action } = setup();

    await action.run('x', () => Promise.reject(new Error('boom')), 'x.error');
    child.set('b');
    await action.run('y', () => Promise.reject(new Error('boom')), 'y.error');
    child.set('a');

    // Existing child: the same action, so its failure is still there, and a second failure
    // replaces it rather than starting from idle in a fresh action.
    expect(action.state()).toEqual({ status: 'error', id: 'x', message: 'x.error' });
    await action.run('x2', () => Promise.reject(new Error('boom')), 'x2.error');
    expect(action.state()).toEqual({ status: 'error', id: 'x2', message: 'x2.error' });
    child.set('b');
    expect(action.state()).toEqual({ status: 'error', id: 'y', message: 'y.error' });
  });
});

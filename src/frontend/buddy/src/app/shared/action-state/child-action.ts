import { computed } from '@angular/core';

import { Action, createAction } from './action-state';

// An Action that keeps its own state per child, so a failure or a pending save for one child never
// shows on (or blocks) another child's page when the page switches child in place. childId is read
// when state is read, so state, busy and isBusy follow the child selected now. run() captures the
// child once at its start and settles that child's state after the await, whichever child is
// selected by then. fail(), reset() and clearError() act on the child selected when they are called.
export function createChildAction<Id = true>(childId: () => string): Action<Id> {
  // Plain Map, never a signal: looking an action up while a computed reads it must not write a signal.
  const actions = new Map<string, Action<Id>>();

  const actionFor = (child: string): Action<Id> => {
    const existing = actions.get(child);

    if (existing) {
      return existing;
    }

    const created = createAction<Id>();
    actions.set(child, created);
    return created;
  };

  const current = (): Action<Id> => actionFor(childId());

  return {
    state: computed(() => current().state()),
    busy: computed(() => current().busy()),
    isBusy: (id) => current().isBusy(id),
    run: (id, work, errorMessage) => actionFor(childId()).run(id, work, errorMessage),
    fail: (id, message) => current().fail(id, message),
    reset: () => current().reset(),
    clearError: () => current().clearError(),
  };
}

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GroupsService } from '../../../../core/groups.service';
import { CreateChildResult, GuardiansService } from '../../../../core/guardians.service';
import { OnboardingSetup } from '../../../../core/onboarding.service';
import {
  buttonByText,
  child,
  settle,
  setupWith,
  submit,
  typeInto,
} from '../../../../../testing/onboarding-fixture';
import { ChildrenStep } from './children-step';

describe('ChildrenStep', () => {
  const created: CreateChildResult = {
    ...child('child-new', 'Emil'),
    username: 'emil',
    temporaryPassword: 'one-time-123',
  };

  async function setup(
    setupState: OnboardingSetup = setupWith(),
    stubs: { guardians?: Partial<GuardiansService>; groups?: Partial<GroupsService> } = {},
  ) {
    const guardians: Partial<GuardiansService> = {
      createChild: vi.fn(async () => created),
      resetChildPassword: vi.fn(async () => ({ username: 'ada', temporaryPassword: 'fresh-456' })),
      ...stubs.guardians,
    };
    const groups: Partial<GroupsService> = {
      addChildToGroup: vi.fn(async () => {}),
      ...stubs.groups,
    };

    await TestBed.configureTestingModule({
      imports: [ChildrenStep],
      providers: [
        { provide: GuardiansService, useValue: guardians },
        { provide: GroupsService, useValue: groups },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ChildrenStep);
    fixture.componentRef.setInput('setup', setupState);
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    await settle(fixture);

    return { fixture, compiled: fixture.nativeElement as HTMLElement, guardians, groups, changed };
  }

  type Fixture = Awaited<ReturnType<typeof setup>>['fixture'];

  const input = (compiled: HTMLElement, id: string): HTMLInputElement =>
    compiled.querySelector<HTMLInputElement>(`#onboardingChild${id}`)!;

  async function fillAndSubmit(
    fixture: Fixture,
    values: { givenName: string; familyName: string; username: string },
  ) {
    const compiled = fixture.nativeElement as HTMLElement;
    typeInto(input(compiled, 'GivenName'), values.givenName);
    typeInto(input(compiled, 'FamilyName'), values.familyName);
    typeInto(input(compiled, 'Username'), values.username);
    await settle(fixture);
    submit(compiled);
    await settle(fixture);
  }

  const addChild = (fixture: Fixture) =>
    fillAndSubmit(fixture, { givenName: 'Emil', familyName: 'Hansen', username: 'emil' });

  // navigator.clipboard is normally an accessor on Navigator.prototype: remove the own property
  // again, or restore the one that was there, so the other cases are unaffected.
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

  function stubClipboard(writeText: ReturnType<typeof vi.fn>): void {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  }

  afterEach(() => {
    if (originalClipboard) {
      Object.defineProperty(navigator, 'clipboard', originalClipboard);
    } else {
      delete (navigator as unknown as { clipboard?: unknown }).clipboard;
    }
  });

  it('creates the child, shows the one-time password and adds them to the group', async () => {
    const { fixture, compiled, guardians, groups, changed } = await setup();

    await addChild(fixture);

    expect(guardians.createChild).toHaveBeenCalledWith({
      givenName: 'Emil',
      familyName: 'Hansen',
      username: 'emil',
    });
    expect(groups.addChildToGroup).toHaveBeenCalledWith('group-1', 'child-new');
    expect(compiled.textContent).toContain('Sign-in for Emil');
    expect(compiled.textContent).toContain('one-time-123');
    expect(changed).toHaveBeenCalled();
  });

  it('says so when the username is taken', async () => {
    const { fixture, compiled, groups, changed } = await setup(setupWith(), {
      guardians: {
        createChild: vi.fn(async () => {
          throw new HttpErrorResponse({ status: 409 });
        }),
      },
    });

    await addChild(fixture);

    expect(compiled.textContent).toContain('That username is taken.');
    expect(groups.addChildToGroup).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });

  it('keeps the created child when joining the group fails, and reports it', async () => {
    const { fixture, compiled, changed } = await setup(setupWith(), {
      groups: {
        addChildToGroup: vi.fn(async () => {
          throw new HttpErrorResponse({ status: 500 });
        }),
      },
    });

    await addChild(fixture);

    expect(compiled.textContent).toContain('one-time-123');
    expect(compiled.textContent).toContain('Unable to add the child to the group.');
    // The reload lists the child outside the group, where the retry lives.
    expect(changed).toHaveBeenCalled();
  });

  it('retries only the membership of a child outside the group', async () => {
    const { compiled, fixture, guardians, groups, changed } = await setup(
      setupWith({ childrenOutsideGroup: [child('child-2', 'Ida')] }),
    );

    expect(compiled.textContent).toContain('Not in the group yet');
    buttonByText(compiled, 'Add to group')!.click();
    await settle(fixture);

    expect(groups.addChildToGroup).toHaveBeenCalledWith('group-1', 'child-2');
    expect(guardians.createChild).not.toHaveBeenCalled();
    expect(changed).toHaveBeenCalled();
  });

  it('gives a child created before a reload a new one-time password', async () => {
    const { compiled, fixture, guardians } = await setup(setupWith({ children: [child()] }));

    buttonByText(compiled, 'New password')!.click();
    await settle(fixture);

    expect(guardians.resetChildPassword).toHaveBeenCalledWith('child-1');
    expect(compiled.textContent).toContain('Sign-in for Ada');
    expect(compiled.textContent).toContain('fresh-456');
  });

  it('starts with empty inputs', async () => {
    const { compiled } = await setup();

    expect(input(compiled, 'GivenName').value).toBe('');
    expect(input(compiled, 'FamilyName').value).toBe('');
    expect(input(compiled, 'Username').value).toBe('');
  });

  it('clears the inputs after a successful add', async () => {
    const { fixture, compiled } = await setup();

    await addChild(fixture);

    expect(input(compiled, 'GivenName').value).toBe('');
    expect(input(compiled, 'FamilyName').value).toBe('');
    expect(input(compiled, 'Username').value).toBe('');
  });

  it('offers Copy before any copy', async () => {
    const { fixture, compiled } = await setup();

    await addChild(fixture);

    expect(buttonByText(compiled, 'Copy')).toBeDefined();
    expect(compiled.textContent).not.toContain('Copied!');
  });

  it('copies the one-time password and confirms it', async () => {
    const writeText = vi.fn(async () => {});
    stubClipboard(writeText);
    const { fixture, compiled } = await setup();
    await addChild(fixture);

    buttonByText(compiled, 'Copy')!.click();
    await settle(fixture);

    expect(writeText).toHaveBeenCalledWith('one-time-123');
    expect(buttonByText(compiled, 'Copied!')).toBeDefined();
    expect(buttonByText(compiled, 'Copy')).toBeUndefined();
  });

  it('goes back to Copy when the clipboard refuses after an earlier copy', async () => {
    const writeText = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('denied'));
    stubClipboard(writeText);
    const { fixture, compiled } = await setup();
    await addChild(fixture);

    buttonByText(compiled, 'Copy')!.click();
    await settle(fixture);
    expect(buttonByText(compiled, 'Copied!')).toBeDefined();

    buttonByText(compiled, 'Copied!')!.click();
    await settle(fixture);

    expect(writeText).toHaveBeenCalledTimes(2);
    expect(buttonByText(compiled, 'Copy')).toBeDefined();
    expect(compiled.textContent).not.toContain('Copied!');
  });

  it('keeps Copy when the clipboard refuses the first copy', async () => {
    stubClipboard(vi.fn(async () => Promise.reject(new Error('denied'))));
    const { fixture, compiled } = await setup();
    await addChild(fixture);

    buttonByText(compiled, 'Copy')!.click();
    await settle(fixture);

    expect(buttonByText(compiled, 'Copy')).toBeDefined();
    expect(compiled.textContent).not.toContain('Copied!');
  });

  it('resets Copied when new credentials are shown', async () => {
    stubClipboard(vi.fn(async () => {}));
    const { fixture, compiled } = await setup(setupWith({ children: [child()] }));
    await addChild(fixture);
    buttonByText(compiled, 'Copy')!.click();
    await settle(fixture);
    expect(buttonByText(compiled, 'Copied!')).toBeDefined();

    buttonByText(compiled, 'New password')!.click();
    await settle(fixture);

    expect(compiled.textContent).toContain('fresh-456');
    expect(buttonByText(compiled, 'Copy')).toBeDefined();
    expect(compiled.textContent).not.toContain('Copied!');
  });

  describe.each([
    ['GivenName', { givenName: '', familyName: 'Hansen', username: 'emil' }],
    ['FamilyName', { givenName: 'Emil', familyName: '', username: 'emil' }],
    ['Username', { givenName: 'Emil', familyName: 'Hansen', username: '' }],
  ])('with a blank %s', (_field, blank) => {
    it.each([
      ['empty', ''],
      ['whitespace-only', '   '],
    ])('does not create a child for an %s value', async (_kind, value) => {
      const { fixture, guardians, changed } = await setup();
      const values = Object.fromEntries(
        Object.entries(blank).map(([key, v]) => [key, v === '' ? value : v]),
      ) as typeof blank;

      await fillAndSubmit(fixture, values);

      expect(guardians.createChild).not.toHaveBeenCalled();
      expect(changed).not.toHaveBeenCalled();
    });
  });

  it('does nothing without a setup group', async () => {
    const { fixture, guardians, groups, changed } = await setup(setupWith({ group: undefined }));

    await addChild(fixture);

    expect(guardians.createChild).not.toHaveBeenCalled();
    expect(groups.addChildToGroup).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });

  it('trims the entered values', async () => {
    const { fixture, guardians } = await setup();

    await fillAndSubmit(fixture, {
      givenName: '  Emil  ',
      familyName: '  Hansen  ',
      username: '  emil  ',
    });

    expect(guardians.createChild).toHaveBeenCalledWith({
      givenName: 'Emil',
      familyName: 'Hansen',
      username: 'emil',
    });
  });

  it.each([
    ['a non-409 HTTP failure', () => new HttpErrorResponse({ status: 500 })],
    ['a non-HTTP failure', () => new Error('boom')],
    [
      'a non-HTTP failure carrying a 409 status',
      () => Object.assign(new Error('boom'), { status: 409 }),
    ],
  ])('shows the generic error for %s', async (_name, makeError) => {
    const { fixture, compiled, groups } = await setup(setupWith(), {
      guardians: {
        createChild: vi.fn(async () => {
          throw makeError();
        }),
      },
    });

    await addChild(fixture);

    expect(compiled.textContent).toContain('Unable to add the child.');
    expect(compiled.textContent).not.toContain('That username is taken');
    expect(groups.addChildToGroup).not.toHaveBeenCalled();
  });

  it('reports a failed password reset', async () => {
    const { fixture, compiled } = await setup(setupWith({ children: [child()] }), {
      guardians: {
        resetChildPassword: vi.fn(async () => {
          throw new HttpErrorResponse({ status: 500 });
        }),
      },
    });

    buttonByText(compiled, 'New password')!.click();
    await settle(fixture);

    expect(compiled.textContent).toContain('Unable to give the child a new password.');
    expect(compiled.textContent).not.toContain('Sign-in for');
  });
});

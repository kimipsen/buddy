import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { GroupsService } from '../../../../core/groups.service';
import { GuardiansService } from '../../../../core/guardians.service';
import {
  buttonByText,
  child,
  settle,
  setupWith,
  submit,
  typeInto,
} from '../../../../../testing/onboarding-fixture';
import { AdultsStep } from './adults-step';

describe('AdultsStep', () => {
  async function setup(
    stubs: { guardians?: Partial<GuardiansService>; groups?: Partial<GroupsService> } = {},
  ) {
    const guardians: Partial<GuardiansService> = {
      inviteGuardian: vi.fn(async () => ({}) as never),
      ...stubs.guardians,
    };
    const groups: Partial<GroupsService> = {
      inviteToGroup: vi.fn(async () => ({}) as never),
      ...stubs.groups,
    };

    await TestBed.configureTestingModule({
      imports: [AdultsStep],
      providers: [
        { provide: GuardiansService, useValue: guardians },
        { provide: GroupsService, useValue: groups },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(AdultsStep);
    fixture.componentRef.setInput(
      'setup',
      setupWith({ children: [child('c1', 'Ada'), child('c2', 'Emil')] }),
    );
    const changed = vi.fn();
    const skip = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    fixture.componentInstance.skip.subscribe(skip);
    await settle(fixture);

    return {
      fixture,
      compiled: fixture.nativeElement as HTMLElement,
      guardians,
      groups,
      changed,
      skip,
    };
  }

  function radio(compiled: HTMLElement, label: string): HTMLButtonElement {
    return Array.from(compiled.querySelectorAll<HTMLButtonElement>('button[role="radio"]')).find(
      (button) => button.textContent?.trim().startsWith(label),
    )!;
  }

  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  const emailInput = (compiled: HTMLElement) =>
    compiled.querySelector<HTMLInputElement>('#onboardingAdultEmail')!;
  const submitButton = (compiled: HTMLElement) =>
    compiled.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const checkedRadios = (compiled: HTMLElement) =>
    compiled.querySelectorAll('button[role="radio"][aria-checked="true"]');

  async function fill(fixture: Awaited<ReturnType<typeof setup>>['fixture'], role?: string) {
    const compiled = fixture.nativeElement as HTMLElement;
    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingAdultEmail')!, 'aunt@buddy.test');
    if (role) {
      radio(compiled, role).click();
    }
    await settle(fixture);
  }

  it('has no preselected group role and requires one', async () => {
    const { fixture, compiled, groups } = await setup();

    expect(compiled.querySelectorAll('button[role="radio"][aria-checked="true"]').length).toBe(1); // only the relationship (Parent) has a default
    await fill(fixture);
    submit(compiled);
    await settle(fixture);

    expect(compiled.textContent).toContain('Choose the access this adult gets.');
    expect(groups.inviteToGroup).not.toHaveBeenCalled();
  });

  it('sends a guardian invitation per selected child and one group invitation', async () => {
    const { fixture, compiled, guardians, groups, changed } = await setup();

    await fill(fixture, 'Member');
    radio(compiled, 'Guardian').click();
    compiled.querySelector<HTMLButtonElement>('button[role="switch"][aria-label="Emil"]')!.click();
    await settle(fixture);
    submit(compiled);
    await settle(fixture);

    expect(guardians.inviteGuardian).toHaveBeenCalledTimes(1);
    expect(guardians.inviteGuardian).toHaveBeenCalledWith('c1', {
      email: 'aunt@buddy.test',
      kind: 'Guardian',
    });
    expect(groups.inviteToGroup).toHaveBeenCalledWith('group-1', {
      email: 'aunt@buddy.test',
      role: 'Member',
    });
    expect(compiled.textContent).toContain('Guardian invitation for Ada');
    expect(compiled.textContent).toContain('Sent');
    expect(changed).toHaveBeenCalled();
  });

  it('keeps successful invitations and retries only the failed one', async () => {
    const inviteGuardian = vi
      .fn()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }))
      .mockResolvedValue({});
    const { fixture, compiled, groups } = await setup({ guardians: { inviteGuardian } });

    await fill(fixture, 'Admin');
    submit(compiled);
    await settle(fixture);

    expect(compiled.textContent).toContain('Failed');
    expect(groups.inviteToGroup).toHaveBeenCalledTimes(1);

    buttonByText(compiled, 'Retry failed invitations')!.click();
    await settle(fixture);

    expect(inviteGuardian).toHaveBeenCalledTimes(3);
    expect(inviteGuardian).toHaveBeenLastCalledWith('c2', {
      email: 'aunt@buddy.test',
      kind: 'Parent',
    });
    expect(groups.inviteToGroup).toHaveBeenCalledTimes(1);
    expect(compiled.textContent).not.toContain('Failed');
  });

  it('keeps a child the guardian unticked unticked when the setup reloads', async () => {
    const { fixture, compiled } = await setup();
    const emil = () =>
      compiled.querySelector<HTMLButtonElement>('button[role="switch"][aria-label="Emil"]')!;

    emil().click();
    await settle(fixture);
    fixture.componentRef.setInput(
      'setup',
      setupWith({ children: [child('c1', 'Ada'), child('c2', 'Emil'), child('c3', 'Ida')] }),
    );
    await settle(fixture);

    expect(emil().getAttribute('aria-checked')).toBe('false');
    expect(
      compiled
        .querySelector('button[role="switch"][aria-label="Ida"]')!
        .getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('lets the guardian skip the step', async () => {
    const { compiled, skip, groups } = await setup();

    buttonByText(compiled, 'Skip for now')!.click();

    expect(skip).toHaveBeenCalled();
    expect(groups.inviteToGroup).not.toHaveBeenCalled();
  });

  it('starts with an empty form that is not skipped and has no role error', async () => {
    const { fixture, compiled } = await setup();

    expect(compiled.textContent).not.toContain('You skipped this step');
    expect(emailInput(compiled).value).toBe('');
    expect(compiled.querySelector('[role="alert"]')).toBeNull();

    fixture.componentRef.setInput('skipped', true);
    await settle(fixture);

    expect(compiled.textContent).toContain('You skipped this step');
  });

  it('shows the sending state and locks the buttons while an invitation is pending', async () => {
    const group = deferred<never>();
    const { fixture, compiled } = await setup({
      groups: { inviteToGroup: vi.fn(() => group.promise) },
    });

    await fill(fixture, 'Member');
    submit(compiled);
    await settle(fixture);

    expect(compiled.textContent).toContain('Sending…');
    expect(compiled.textContent).toContain('Sent');
    expect(submitButton(compiled).disabled).toBe(true);
    expect(buttonByText(compiled, 'Skip for now')!.disabled).toBe(true);
    expect(buttonByText(compiled, 'Retry failed invitations')).toBeUndefined();

    group.resolve({} as never);
    await settle(fixture);

    expect(compiled.textContent).not.toContain('Sending…');
    expect(buttonByText(compiled, 'Skip for now')!.disabled).toBe(false);
  });

  it('blocks sending while an invitation has failed and allows it again once none have', async () => {
    const inviteGuardian = vi
      .fn()
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }))
      .mockResolvedValue({});
    const { fixture, compiled } = await setup({ guardians: { inviteGuardian } });

    await fill(fixture, 'Admin');
    expect(submitButton(compiled).disabled).toBe(false);

    submit(compiled);
    await settle(fixture);

    expect(emailInput(compiled).value).toBe('aunt@buddy.test');
    expect(submitButton(compiled).disabled).toBe(true);

    buttonByText(compiled, 'Retry failed invitations')!.click();
    await settle(fixture);
    await fill(fixture);

    expect(submitButton(compiled).disabled).toBe(false);
  });

  it('labels the relationship and lists one row per child plus the group', async () => {
    const { fixture, compiled } = await setup();

    expect(radio(compiled, 'Parent')).toBeDefined();
    expect(radio(compiled, 'Parent').textContent?.trim().startsWith('Parent')).toBe(true);

    await fill(fixture, 'Member');
    submit(compiled);
    await settle(fixture);

    const rows = Array.from(compiled.querySelectorAll('[role="status"] li')).map((li) =>
      li.textContent?.trim(),
    );
    expect(rows.length).toBe(3);
    expect(rows[0]).toContain('Guardian invitation for Ada');
    expect(rows[1]).toContain('Guardian invitation for Emil');
    expect(rows[2]).toContain('Invitation to the group');
  });

  it('invites a child who was unticked and ticked again', async () => {
    const { fixture, compiled, guardians, groups } = await setup();
    const emil = () =>
      compiled.querySelector<HTMLButtonElement>('button[role="switch"][aria-label="Emil"]')!;

    emil().click();
    await settle(fixture);
    emil().click();
    await settle(fixture);
    await fill(fixture, 'Member');
    submit(compiled);
    await settle(fixture);

    expect(guardians.inviteGuardian).toHaveBeenCalledTimes(2);
    expect(guardians.inviteGuardian).toHaveBeenCalledWith('c1', expect.anything());
    expect(guardians.inviteGuardian).toHaveBeenCalledWith('c2', expect.anything());
    expect(groups.inviteToGroup).toHaveBeenCalledTimes(1);
  });

  it('clears the role error once a role is chosen', async () => {
    const { fixture, compiled } = await setup();

    await fill(fixture);
    submit(compiled);
    await settle(fixture);
    expect(compiled.querySelector('[role="alert"]')).not.toBeNull();

    radio(compiled, 'Member').click();
    await settle(fixture);

    expect(compiled.querySelector('[role="alert"]')).toBeNull();
  });

  it('trims the email before inviting', async () => {
    const { fixture, compiled, guardians, groups } = await setup();

    // An <input type="email"> strips the padding itself, so set the signal the form reads.
    fixture.componentInstance['email'].set('  aunt@buddy.test  ');
    radio(compiled, 'Member').click();
    await settle(fixture);
    submit(compiled);
    await settle(fixture);

    expect(guardians.inviteGuardian).toHaveBeenCalledWith('c1', {
      email: 'aunt@buddy.test',
      kind: 'Parent',
    });
    expect(groups.inviteToGroup).toHaveBeenCalledWith('group-1', {
      email: 'aunt@buddy.test',
      role: 'Member',
    });
  });

  it.each(['', '   '])('sends nothing for the blank email %j', async (blank) => {
    const { fixture, compiled, guardians, groups } = await setup();

    fixture.componentInstance['email'].set(blank);
    radio(compiled, 'Member').click();
    await settle(fixture);
    submit(compiled);
    await settle(fixture);

    expect(guardians.inviteGuardian).not.toHaveBeenCalled();
    expect(groups.inviteToGroup).not.toHaveBeenCalled();
    expect(compiled.querySelector('[role="status"]')).toBeNull();
  });

  it('ignores a second submit while invitations are pending', async () => {
    const group = deferred<never>();
    const { fixture, compiled, guardians, groups } = await setup({
      groups: { inviteToGroup: vi.fn(() => group.promise) },
    });

    await fill(fixture, 'Member');
    submit(compiled);
    await settle(fixture);
    submit(compiled);
    await settle(fixture);

    expect(guardians.inviteGuardian).toHaveBeenCalledTimes(2);
    expect(groups.inviteToGroup).toHaveBeenCalledTimes(1);

    group.resolve({} as never);
    await settle(fixture);
  });

  it('resets the form after a clean send', async () => {
    const { fixture, compiled } = await setup();

    await fill(fixture, 'Member');
    submit(compiled);
    await settle(fixture);

    expect(emailInput(compiled).value).toBe('');
    expect(checkedRadios(compiled).length).toBe(1);
    expect(radio(compiled, 'Member').getAttribute('aria-checked')).toBe('false');
  });

  it('keeps the email and role after a send with failures', async () => {
    const inviteGuardian = vi.fn().mockRejectedValue(new HttpErrorResponse({ status: 500 }));
    const { fixture, compiled } = await setup({ guardians: { inviteGuardian } });

    await fill(fixture, 'Member');
    submit(compiled);
    await settle(fixture);

    expect(emailInput(compiled).value).toBe('aunt@buddy.test');
    expect(radio(compiled, 'Member').getAttribute('aria-checked')).toBe('true');
  });
});

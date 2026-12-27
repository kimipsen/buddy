import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { GroupSummary, GroupsService } from '../../../../core/groups.service';
import { EMPTY_SETUP, OnboardingSetup } from '../../../../core/onboarding.service';
import {
  buttonByText,
  groupDetail,
  settle,
  setupWith,
  submit,
  typeInto,
} from '../../../../../testing/onboarding-fixture';
import { GroupStep } from './group-step';

describe('GroupStep', () => {
  async function setup(setupState: OnboardingSetup, groups: Partial<GroupsService> = {}) {
    const groupsStub: Partial<GroupsService> = {
      listMyGroups: vi.fn(async (): Promise<GroupSummary[]> => []),
      createGroup: vi.fn(async () => ({ id: 'group-new', name: 'Home', role: 'Owner' as const })),
      ...groups,
    };

    await TestBed.configureTestingModule({
      imports: [GroupStep],
      providers: [{ provide: GroupsService, useValue: groupsStub }],
    }).compileComponents();

    const fixture = TestBed.createComponent(GroupStep);
    fixture.componentRef.setInput('setup', setupState);
    const chosen = vi.fn();
    fixture.componentInstance.groupChosen.subscribe(chosen);
    await settle(fixture);

    return { fixture, compiled: fixture.nativeElement as HTMLElement, groups: groupsStub, chosen };
  }

  async function createNamed(fixture: Awaited<ReturnType<typeof setup>>['fixture'], name: string) {
    const compiled = fixture.nativeElement as HTMLElement;
    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingGroupName')!, name);
    await settle(fixture);
    submit(compiled);
    await settle(fixture);
  }

  it('creates the group and hands its id on', async () => {
    const { fixture, groups, chosen } = await setup(EMPTY_SETUP);

    await createNamed(fixture, '  Home  ');

    expect(groups.createGroup).toHaveBeenCalledWith({ name: 'Home' });
    expect(chosen).toHaveBeenCalledWith('group-new');
  });

  it('re-sends the group it already created instead of creating a second one', async () => {
    const { fixture, groups, chosen } = await setup(EMPTY_SETUP);

    await createNamed(fixture, 'Home');
    submit(fixture.nativeElement);
    await settle(fixture);

    expect(groups.createGroup).toHaveBeenCalledTimes(1);
    expect(chosen).toHaveBeenCalledTimes(2);
    expect(chosen).toHaveBeenLastCalledWith('group-new');
  });

  it('shows an error when the group cannot be created', async () => {
    const { fixture, compiled, chosen } = await setup(EMPTY_SETUP, {
      createGroup: vi.fn(async () => {
        throw new HttpErrorResponse({ status: 500 });
      }),
    });

    await createNamed(fixture, 'Home');

    expect(compiled.textContent).toContain('Unable to create the group.');
    expect(chosen).not.toHaveBeenCalled();
  });

  it('offers only groups the guardian manages to continue with', async () => {
    const { compiled, chosen } = await setup(EMPTY_SETUP, {
      listMyGroups: vi.fn(async (): Promise<GroupSummary[]> => [
        { id: 'owned', name: 'Owned', role: 'Owner' },
        { id: 'admin', name: 'Admined', role: 'Admin' },
        { id: 'member', name: 'Joined', role: 'Member' },
      ]),
    });

    expect(buttonByText(compiled, 'Use Joined')).toBeUndefined();
    buttonByText(compiled, 'Use Admined')!.click();

    expect(chosen).toHaveBeenCalledWith('admin');
    expect(buttonByText(compiled, 'Use Owned')).toBeDefined();
  });

  it('starts with an empty name and a disabled submit button', async () => {
    const { compiled } = await setup(EMPTY_SETUP);

    expect(compiled.querySelector<HTMLInputElement>('#onboardingGroupName')!.value).toBe('');
    expect(compiled.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
  });

  it('leaves the setup group out of the groups it offers', async () => {
    const { fixture } = await setup(setupWith({ group: groupDetail({ id: 'group-1' }) }), {
      listMyGroups: vi.fn(async (): Promise<GroupSummary[]> => [
        { id: 'group-1', name: 'Setup', role: 'Owner' },
        { id: 'other', name: 'Other', role: 'Admin' },
        { id: 'member', name: 'Joined', role: 'Member' },
      ]),
    });
    const instance = fixture.componentInstance as unknown as {
      manageableGroups(): GroupSummary[];
    };

    expect(instance.manageableGroups().map((group) => group.id)).toEqual(['other']);
  });

  it('says so, without the existing-groups heading, when the groups cannot be loaded', async () => {
    const { compiled } = await setup(EMPTY_SETUP, {
      listMyGroups: vi.fn(async (): Promise<GroupSummary[]> => {
        throw new HttpErrorResponse({ status: 500 });
      }),
    });

    expect(compiled.textContent).toContain('Unable to load your groups.');
    expect(compiled.querySelector('h3')).toBeNull();
  });

  it('shows no load error when the groups load', async () => {
    const { compiled } = await setup(EMPTY_SETUP);

    expect(compiled.textContent).not.toContain('Unable to load your groups.');
  });

  it('ignores a submit with an empty name', async () => {
    const { fixture, groups, chosen } = await setup(EMPTY_SETUP);

    submit(fixture.nativeElement);
    await settle(fixture);

    expect(groups.createGroup).not.toHaveBeenCalled();
    expect(chosen).not.toHaveBeenCalled();
  });

  it('ignores a submit with a whitespace-only name', async () => {
    const { fixture, groups, chosen } = await setup(EMPTY_SETUP);
    const compiled = fixture.nativeElement as HTMLElement;

    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingGroupName')!, '   ');
    await settle(fixture);
    submit(compiled);
    await settle(fixture);

    expect(groups.createGroup).not.toHaveBeenCalled();
    expect(chosen).not.toHaveBeenCalled();
  });

  it('explains a setup group that is gone', async () => {
    const { compiled } = await setup({ ...EMPTY_SETUP, groupMissing: true });

    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain('no longer available');
  });

  it('shows the chosen group instead of the form', async () => {
    const { compiled } = await setup(setupWith());

    expect(compiled.textContent).toContain('Your group: The Hansens');
    expect(compiled.querySelector('form')).toBeNull();
  });
});

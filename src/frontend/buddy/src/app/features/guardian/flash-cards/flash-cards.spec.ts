import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { FlashCardSet, FlashCardsService } from '../../../core/flash-cards.service';
import { ChildSummary, GuardiansService } from '../../../core/guardians.service';
import { GuardianFlashCards } from './flash-cards';
import { FlashCardLibrary } from './flash-card-library/flash-card-library';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < 4; round++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  fixture.detectChanges();
}

function child(id: string, givenName: string): ChildSummary {
  return {
    id,
    name: { givenName, familyName: 'Kid' },
    guardianLinkId: `link-${id}`,
    kind: 'Parent',
    language: 'en',
    timeZoneId: 'UTC',
  } as ChildSummary;
}

const SET: FlashCardSet = {
  id: 's1',
  ownerId: 'g',
  name: 'Plus up to 20',
  kind: 'Math',
  math: { operation: 'Addition', limit: 20 },
  cards: [],
  uniqueCardCount: 231,
  builtInKey: null,
  exampleCard: null,
};

const SET_2: FlashCardSet = {
  ...SET,
  id: 's2',
  name: 'Times table 7',
  math: { operation: 'Multiplication', limit: 7 },
  uniqueCardCount: 70,
};

const SET_3: FlashCardSet = {
  ...SET,
  id: 's3',
  name: 'Capitals',
  kind: 'Text',
  math: null,
  uniqueCardCount: 0,
};

function setup(
  options: { childParam?: string; sets?: Promise<FlashCardSet[]>; route?: false } = {},
) {
  const getChildFlashCards = vi
    .fn()
    .mockResolvedValue({ childId: 'x', enabledSets: [], games: [] });
  TestBed.configureTestingModule({
    providers: [
      {
        provide: FlashCardsService,
        useValue: {
          listSets: () => options.sets ?? Promise.resolve([SET]),
          getChildFlashCards,
        },
      },
      {
        provide: GuardiansService,
        useValue: {
          listMyChildren: () => Promise.resolve([child('c1', 'Emil'), child('c2', 'Ida')]),
        },
      },
      ...(options.route === false
        ? []
        : [
            {
              provide: ActivatedRoute,
              useValue: {
                snapshot: {
                  queryParamMap: convertToParamMap(
                    options.childParam ? { child: options.childParam } : {},
                  ),
                },
              },
            },
          ]),
    ],
  });
  const fixture = TestBed.createComponent(GuardianFlashCards);
  return { fixture, el: fixture.nativeElement as HTMLElement, getChildFlashCards };
}

function tab(el: HTMLElement, text: string): HTMLButtonElement {
  return Array.from(el.querySelectorAll<HTMLButtonElement>('button[role="radio"]')).find(
    (b) => b.textContent?.trim() === text,
  )!;
}

function library(fixture: ComponentFixture<unknown>): FlashCardLibrary {
  return fixture.debugElement.query(By.directive(FlashCardLibrary)).componentInstance;
}

function setIds(fixture: ComponentFixture<unknown>): string[] {
  return (fixture.componentInstance as unknown as { sets(): FlashCardSet[] })
    .sets()
    .map((set) => set.id);
}

describe('GuardianFlashCards', () => {
  it('opens on the library tab', async () => {
    const { fixture, el, getChildFlashCards } = setup();
    await settle(fixture);

    expect(el.querySelector('h2')?.textContent).toContain('Flash cards');
    expect(tab(el, 'Card sets').getAttribute('aria-checked')).toBe('true');
    expect(el.textContent).toContain('Plus up to 20');
    expect(getChildFlashCards).not.toHaveBeenCalled();
  });

  it('shows a loading message, then an error when the sets cannot be loaded', async () => {
    const { fixture, el } = setup({ sets: Promise.reject(new Error('x')) });
    fixture.detectChanges();
    expect(el.textContent).toContain('Loading flash cards…');

    await settle(fixture);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load the flash cards.',
    );
  });

  it('opens the per-child tab on the first child', async () => {
    const { fixture, el, getChildFlashCards } = setup();
    await settle(fixture);

    tab(el, 'Per child').click();
    await settle(fixture);

    expect(getChildFlashCards).toHaveBeenCalledExactlyOnceWith('c1');
    expect(el.textContent).toContain('Flash cards for Emil');
  });

  it('preselects the child and tab from ?child=', async () => {
    const { fixture, el, getChildFlashCards } = setup({ childParam: 'c2' });
    await settle(fixture);

    expect(tab(el, 'Per child').getAttribute('aria-checked')).toBe('true');
    expect(getChildFlashCards).toHaveBeenCalledExactlyOnceWith('c2');
    expect(el.textContent).toContain('Flash cards for Ida');
  });

  it('falls back to the first child for an unknown ?child=', async () => {
    const { fixture, getChildFlashCards } = setup({ childParam: 'nope' });
    await settle(fixture);

    expect(getChildFlashCards).toHaveBeenCalledExactlyOnceWith('c1');
  });

  it('switches child from the selector', async () => {
    const { fixture, el, getChildFlashCards } = setup({ childParam: 'c1' });
    await settle(fixture);

    const select = el.querySelector<HTMLSelectElement>('#flashCardsChildId')!;
    select.value = select.options[1]!.value;
    select.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(getChildFlashCards).toHaveBeenLastCalledWith('c2');
    expect(el.textContent).toContain('Flash cards for Ida');
  });

  it('works without an ActivatedRoute: library tab, no child selected', () => {
    const { fixture } = setup({ route: false });
    const page = fixture.componentInstance as unknown as {
      tab(): string;
      selectedChildId(): string | undefined;
    };

    expect(page.tab()).toBe('library');
    expect(page.selectedChildId()).toBeUndefined();
  });

  it('tracks the selected child by id', async () => {
    const { fixture, el } = setup({ childParam: 'c1' });
    await settle(fixture);
    const page = fixture.componentInstance as unknown as {
      selectedChild(): ChildSummary | undefined;
    };
    expect(page.selectedChild()?.id).toBe('c1');

    const select = el.querySelector<HTMLSelectElement>('#flashCardsChildId')!;
    select.value = select.options[1]!.value;
    select.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(page.selectedChild()?.id).toBe('c2');
  });

  describe('library edits', () => {
    async function openLibrary() {
      const ctx = setup({ sets: Promise.resolve([SET, SET_2, SET_3]) });
      await settle(ctx.fixture);
      return ctx;
    }

    it('appends a newly saved set', async () => {
      const { fixture, el } = await openLibrary();
      const created: FlashCardSet = { ...SET, id: 's4', name: 'Brand new set' };

      library(fixture).setSaved.emit(created);
      await settle(fixture);

      expect(setIds(fixture)).toEqual(['s1', 's2', 's3', 's4']);
      expect(el.textContent).toContain('Brand new set');
    });

    it('replaces an edited set in place and leaves the others untouched', async () => {
      const { fixture, el } = await openLibrary();
      const sets = (fixture.componentInstance as unknown as { sets(): FlashCardSet[] }).sets;
      const [first, , third] = sets();
      const edited: FlashCardSet = { ...SET_2, name: 'Renamed set' };

      library(fixture).setSaved.emit(edited);
      await settle(fixture);

      const after = sets();
      expect(after).toHaveLength(3);
      expect(after[0]).toBe(first);
      expect(after[1]).toBe(edited);
      expect(after[2]).toBe(third);
      expect(el.textContent).toContain('Renamed set');
    });

    it('removes a deleted set', async () => {
      const { fixture } = await openLibrary();

      library(fixture).setDeleted.emit('s2');
      await settle(fixture);

      expect(setIds(fixture)).toEqual(['s1', 's3']);
    });
  });
});

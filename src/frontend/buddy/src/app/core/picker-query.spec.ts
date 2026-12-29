import { describe, expect, it } from 'vitest';

import { closedQuery, type PickerLabel } from './picker-query';

const pancakes: PickerLabel = { icon: '🥞', name: 'Pancakes' };
const tacos: PickerLabel = { icon: '🌮', name: 'Tacos' };
const plain = (name: string): PickerLabel => ({ icon: '', name });

describe('closedQuery', () => {
  it('drops the icon and the space after it', () => {
    expect(closedQuery('🥞 Pancake', pancakes, false)).toBe('Pancake');
  });

  it('drops the icon when the space after it was deleted', () => {
    expect(closedQuery('🥞Pancake', pancakes, false)).toBe('Pancake');
  });

  it('keeps the text typed after the name', () => {
    expect(closedQuery('🌮 Tacosk', tacos, false)).toBe('k');
    expect(closedQuery('Tacosk', plain('Tacos'), false)).toBe('k');
  });

  it('searches the whole text when everything was replaced', () => {
    expect(closedQuery('Taco Soup', plain('Taco'), true)).toBe('Taco Soup');
    expect(closedQuery('🥞 Pancakes', pancakes, true)).toBe('Pancakes');
  });

  it('searches the whole name part when the selection started after the icon, before the space', () => {
    expect(closedQuery('🥞Pancakes Waffle', pancakes, true)).toBe('Pancakes Waffle');
  });

  it('keeps the name when the value is the name after the icon is dropped', () => {
    expect(closedQuery('🥞Pancakes', pancakes, false)).toBe('Pancakes');
    expect(closedQuery('Pancakes', plain('Pancakes'), false)).toBe('Pancakes');
  });

  it('keeps an edited name as it is', () => {
    expect(closedQuery('🌮 Taco', tacos, false)).toBe('Taco');
    expect(closedQuery('my Tacos', plain('Tacos'), false)).toBe('my Tacos');
  });

  it('does not drop an icon the label does not have', () => {
    expect(closedQuery('🥞 Pancake', plain('Pancakes'), false)).toBe('🥞 Pancake');
  });

  it('is empty for an empty value', () => {
    expect(closedQuery('', pancakes, false)).toBe('');
    expect(closedQuery('', pancakes, true)).toBe('');
  });

  it('returns the text as it is when there is no name', () => {
    expect(closedQuery('soup', plain(''), false)).toBe('soup');
    expect(closedQuery('soup', plain(''), true)).toBe('soup');
  });
});

import { describe, expect, it } from 'vitest';

import { typedAfterLabel } from './picker-query';

describe('typedAfterLabel', () => {
  it('keeps only the text typed after the label', () => {
    expect(typedAfterLabel('🌮 Tacossoup', '🌮 Tacos')).toBe('soup');
  });

  it('is empty when nothing was typed after the label', () => {
    expect(typedAfterLabel('🌮 Tacos', '🌮 Tacos')).toBe('');
  });

  it('keeps the whole text when nothing is selected', () => {
    expect(typedAfterLabel('soup', '')).toBe('soup');
  });

  it('keeps the whole text when the label was edited or replaced', () => {
    expect(typedAfterLabel('🌮 Taco', '🌮 Tacos')).toBe('🌮 Taco');
    expect(typedAfterLabel('my 🌮 Tacos', '🌮 Tacos')).toBe('my 🌮 Tacos');
    expect(typedAfterLabel('', '🌮 Tacos')).toBe('');
  });
});

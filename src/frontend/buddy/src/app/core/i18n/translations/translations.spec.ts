import { describe, expect, it } from 'vitest';

import { SUPPORTED_LANGUAGES } from '../language';
import { TranslationValue } from '../translation.types';
import { loadDictionary } from '.';

// Every leaf of a dictionary as [dotted key, value].
function leaves(value: TranslationValue, path = ''): [string, string][] {
  if (typeof value === 'string') {
    return [[path, value]];
  }

  return Object.entries(value).flatMap(([key, child]) =>
    leaves(child, path ? `${path}.${key}` : key),
  );
}

describe('translation dictionaries', () => {
  it.each(SUPPORTED_LANGUAGES)('has text for every key in %s', async (language) => {
    const dictionary = await loadDictionary(language);

    const blank = leaves(dictionary)
      .filter(([, text]) => text.trim() === '')
      .map(([key]) => key);

    expect(blank).toEqual([]);
  });

  // A late failure names the child it was for, so its text needs the {name} parameter. Key parity
  // alone would not notice a translation that dropped it.
  it.each(SUPPORTED_LANGUAGES)(
    'names the child in every late failure text in %s',
    async (language) => {
      const dictionary = await loadDictionary(language);

      const lateKeys = leaves(dictionary).filter(([key]) =>
        /\.late(Save|Clear|Create|Revoke|Action)Error$/.test(key),
      );

      expect(lateKeys.length).toBeGreaterThan(0);
      expect(lateKeys.filter(([, text]) => !text.includes('{name}')).map(([key]) => key)).toEqual(
        [],
      );
    },
  );
});

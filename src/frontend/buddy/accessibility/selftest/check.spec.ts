import { expect, test } from '@playwright/test';
import axe from 'axe-core';

import { AXE_TAGS, checkPage } from '../check';
import { summaryOf } from '../write-report';
import { BROKEN, CLEAN, ORIGIN, TINY_TARGETS, serve } from './fixtures';

// checkPage against small fixture pages: a known-bad page must report, a known-good one must not,
// so a check that silently finds nothing fails here.

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
});

test('an unlabelled input and low contrast text are errors', async ({ page }) => {
  await serve(page, BROKEN);
  await page.goto(`${ORIGIN}/`);

  const findings = await checkPage(page);
  const errors = findings.filter((finding) => finding.classification === 'error');

  expect(errors.map((finding) => finding.rule)).toEqual(
    expect.arrayContaining(['label', 'color-contrast']),
  );
  expect(errors.find((finding) => finding.rule === 'label')?.target).toContain('#name');
});

test('the labelled page with dark text has no findings', async ({ page }) => {
  await serve(page, CLEAN);
  await page.goto(`${ORIGIN}/`);

  expect(await checkPage(page)).toEqual([]);
});

test('an injected analyze that throws is a failure, not an empty result', async ({ page }) => {
  await serve(page, CLEAN);
  await page.goto(`${ORIGIN}/`);

  await expect(
    checkPage(page, {
      analyze: async () => {
        throw new Error('boom');
      },
    }),
  ).rejects.toThrow(/axe could not check the page: boom/);
});

test('an injected analyze result goes through the classification', async ({ page }) => {
  await serve(page, CLEAN);
  await page.goto(`${ORIGIN}/`);

  const findings = await checkPage(page, {
    analyze: async () => ({
      violations: [
        {
          id: 'made-up',
          impact: 'serious',
          help: 'h',
          tags: ['wcag2aa'],
          nodes: [{ target: ['#a'] }],
        },
      ],
      incomplete: [{ id: 'maybe', tags: ['wcag2aa'], nodes: [{ target: ['#b'] }] }],
    }),
  });

  expect(findings.map((finding) => [finding.rule, finding.classification])).toEqual([
    ['made-up', 'error'],
    ['maybe', 'to-judge'],
  ]);
});

test('transitions and animations are off while axe runs', async ({ page }) => {
  await serve(page, CLEAN);
  await page.goto(`${ORIGIN}/`);

  let duringAnalyze = '';
  await checkPage(page, {
    analyze: async (target) => {
      duringAnalyze = await target.evaluate(
        () => getComputedStyle(document.querySelector('h1')!).transitionDuration,
      );
      return {};
    },
  });

  expect(duringAnalyze).toBe('0s');
});

test('two adjacent tiny targets fail target-size, and the configured tags include the rule', async ({
  page,
}) => {
  await serve(page, TINY_TARGETS);
  await page.goto(`${ORIGIN}/`);

  const findings = await checkPage(page);
  const rules = axe.getRules([...AXE_TAGS]).map((rule) => rule.ruleId);

  // The rule has to be part of what the check runs, or the WCAG 2.2 target size goes unchecked.
  expect(rules, `axe ${axe.version} rules for ${AXE_TAGS.join(', ')}`).toContain('target-size');
  expect(
    findings.map((finding) => finding.rule),
    `axe ${axe.version} reported no target-size finding`,
  ).toContain('target-size');
});

test('a job summary over the limit is cut at a line and says where the rest is', () => {
  expect(summaryOf('one\ntwo\n', 100)).toBe('one\ntwo\n');

  const cut = summaryOf('| å |\n'.repeat(50), 100);

  expect(Buffer.byteLength(cut)).toBeLessThan(200);
  expect(cut).toMatch(/^(\| å \|\n)+\n\*\*Cut off here: .*a11y-report/);
});

// The detail of a finding is read from the real axe output, not only from the made-up shapes of the
// unit spec: the numbers in it are what tells a fix from the next finding.
test('a real contrast finding carries the measured ratio, a label finding its reason', async ({
  page,
}) => {
  await serve(page, BROKEN);
  await page.goto(`${ORIGIN}/`);

  const findings = await checkPage(page);
  const contrast = findings.find((finding) => finding.rule === 'color-contrast');
  const label = findings.find((finding) => finding.rule === 'label');

  expect(contrast?.detail).toMatch(/contrast of \d+(\.\d+)?/i);
  expect(label?.detail).toMatch(/label/i);

  for (const finding of findings) {
    expect(finding.detail).not.toContain('\n');
    expect(finding.detail.length).toBeLessThanOrEqual(240);
  }
});

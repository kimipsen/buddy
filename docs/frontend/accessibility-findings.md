# Accessibility findings on 2027-01-01

What the [accessibility check](accessibility.md) reports after [#380](https://github.com/kimipsen/buddy/issues/380), from its [CI run 53205662375](https://github.com/kimipsen/buddy/actions/runs/53205662375) (axe-core 4.14.1): 236 screens checked, **0 errors**, 616 to judge, 8 skipped. The first full run had 199 errors; this file replaced that list. A snapshot, not kept up to date: run the check for the state today. What each kind of finding means and why it stays is in [accessibility.md](accessibility.md#to-judge). A screen without variants in parentheses has the finding in all four (light and dark, desktop and phone).

## Errors

None.

## color-contrast

[Elements must meet minimum color contrast ratio thresholds](https://dequeuniversity.com/rules/axe/4.14/color-contrast) (serious, 399 elements).

Element content contains only non-text characters (222):

- `.-mx-2.rounded-md:nth-child(2) > .items-start.gap-x-3.gap-y-1 > .order-last.min-w-0.basis-full > p > .mr-3:nth-child(1) > .text-emerald-700.dark\:text-emerald-400[title="taken"]`: `guardian-medicine-effects`
- `.-mx-2.rounded-md:nth-child(2) > .items-start.gap-x-3.gap-y-1 > .order-last.min-w-0.basis-full > p > .mr-3:nth-child(2) > .text-emerald-700.dark\:text-emerald-400[title="taken"]`: `guardian-medicine-effects`
- `.-mx-2.rounded-md:nth-child(3) > .items-start.gap-x-3.gap-y-1 > .order-last.min-w-0.basis-full > p:nth-child(1) > .mr-3:nth-child(1) > .text-emerald-700.dark\:text-emerald-400[title="taken"]`: `guardian-medicine-effects`
- `.-mx-2.rounded-md:nth-child(3) > .items-start.gap-x-3.gap-y-1 > .order-last.min-w-0.basis-full > p:nth-child(1) > .mr-3:nth-child(2) > .text-emerald-700.dark\:text-emerald-400[title="taken"]`: `guardian-medicine-effects`
- `.-mx-2.rounded-md:nth-child(4) > .items-start.gap-x-3.gap-y-1 > .order-last.min-w-0.basis-full > p > .mr-3:nth-child(1) > .text-emerald-700.dark\:text-emerald-400[title="taken"]`: `guardian-medicine-effects`
- `.-mx-2.rounded-md:nth-child(4) > .items-start.gap-x-3.gap-y-1 > .order-last.min-w-0.basis-full > p > .mr-3:nth-child(2) > .text-emerald-700.dark\:text-emerald-400[title="taken"]`: `guardian-medicine-effects`
- `.-mx-2.rounded-md:nth-child(5) > .items-start.gap-x-3.gap-y-1 > .order-last.min-w-0.basis-full > p > .mr-3:nth-child(1) > .text-emerald-700.dark\:text-emerald-400[title="taken"]`: `guardian-medicine-effects`
- `.-mx-2.rounded-md:nth-child(5) > .items-start.gap-x-3.gap-y-1 > .order-last.min-w-0.basis-full > p > .mr-3:nth-child(2) > .text-emerald-700.dark\:text-emerald-400[title="taken"]`: `guardian-medicine-effects`
- `.-mx-2.rounded-md:nth-child(6) > .items-start.gap-x-3.gap-y-1 > .order-last.min-w-0.basis-full > p > .mr-3:nth-child(1) > .text-emerald-700.dark\:text-emerald-400[title="taken"]`: `guardian-medicine-effects`
- `.-mx-2.rounded-md:nth-child(6) > .items-start.gap-x-3.gap-y-1 > .order-last.min-w-0.basis-full > p > .mr-3:nth-child(2) > .text-emerald-700.dark\:text-emerald-400[title="taken"]`: `guardian-medicine-effects`
- `.-mx-2.rounded-md:nth-child(7) > .items-start.gap-x-3.gap-y-1 > .order-last.min-w-0.basis-full > p > .mr-3:nth-child(1) > .text-emerald-700.dark\:text-emerald-400[title="taken"]`: `guardian-medicine-effects`
- `.-mx-2.rounded-md:nth-child(7) > .items-start.gap-x-3.gap-y-1 > .order-last.min-w-0.basis-full > p > .mr-3:nth-child(2) > .text-emerald-700.dark\:text-emerald-400[title="taken"]`: `guardian-medicine-effects`
- `.bg-slate-50.dark\:bg-slate-800.border-slate-200:nth-child(1) > .ml-2.border-l-2.pl-3 > .gap-y-1.gap-x-3.flex-wrap:nth-child(1) > .border-emerald-400.bg-emerald-400[aria-label="Mark not done"]`: `child-home`
- `.bg-slate-50.dark\:bg-slate-800.border-slate-200:nth-child(2) > .ml-2.border-l-2.pl-3 > .gap-y-1.gap-x-3.flex-wrap:nth-child(1) > .border-emerald-400.bg-emerald-400[aria-label="Mark not done"]`: `child-home`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(1) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-l-lg.h-8[aria-label="Make row shorter"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(1) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row down"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(2) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row down"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(2) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row up"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(3) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row down"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(3) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row up"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(4) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row down"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(4) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row up"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(5) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row down"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(5) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row up"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(6) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-l-lg.h-8[aria-label="Make row shorter"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(6) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row down"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(6) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row up"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(7) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-l-lg.h-8[aria-label="Make row shorter"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(7) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row up"]`: `guardian-print-template-editor`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 1 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 2 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 3 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 4 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 5 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 1 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 2 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 3 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 4 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 5 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 1 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 2 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 3 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 4 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 5 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 1 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 2 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 3 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 4 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 5 star"]`: `child-home`
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(1) > .justify-between.gap-3 > .gap-2:nth-child(2) > .disabled\:opacity-30.min-h-6[aria-label="Move down"]`: `guardian-task-library`
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(2) > .justify-between.gap-3 > .gap-2:nth-child(2) > .disabled\:opacity-30.min-h-6[aria-label="Move down"]`: `guardian-task-library`
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(2) > .justify-between.gap-3 > .gap-2:nth-child(2) > .disabled\:opacity-30.min-h-6[aria-label="Move up"]`: `guardian-task-library`
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(3) > .justify-between.gap-3 > .gap-2:nth-child(2) > .disabled\:opacity-30.min-h-6[aria-label="Move up"]`: `guardian-task-library`
- `.gap-3:nth-child(1) > .border-emerald-400.bg-emerald-400.text-white`: `child-calendar`
- `.gap-3:nth-child(2) > .border-emerald-400.bg-emerald-400.text-white`: `child-calendar`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(1) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(1) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(1) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(2) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(1) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(3) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(1) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(4) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(1) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(5) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(2) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(1) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(2) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(2) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(2) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(3) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(2) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(4) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(2) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(5) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(3) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(1) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(3) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(2) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(3) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(3) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(3) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(4) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(3) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(5) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(4) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(1) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(4) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(2) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(4) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(3) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(4) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(4) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.grid-cols-1.sm\:grid-cols-7:nth-child(4) > .dark\:border-slate-800.border-slate-200.py-2:nth-child(5) > .min-h-5.truncate.mt-1 > span[aria-hidden="true"]`: `guardian-work-locations`
- `.line-through > span[aria-hidden="true"]`: `guardian-dashboard`
- `.list-none.-ml-6:nth-child(2) > .mr-2.inline-block[data-task="open"] > span[aria-hidden="true"]`: `child-rules`, `guardian-house-rules-print-child`
- `.list-none.-ml-6:nth-child(3) > .mr-2.inline-block[data-task="open"] > span[aria-hidden="true"]`: `child-rules`, `guardian-house-rules-print-child`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.size-8 > span[aria-hidden="true"]`: `child-home`
- `.text-slate-400`: `child-home`
- `.text-xl.leading-none[aria-hidden="true"]`: `guardian-dashboard`
- `app-time-range > .gap-2.flex.items-center > .text-slate-500.dark\:text-slate-400[aria-hidden="true"]`: `guardian-sleep-diary`
- `button[aria-label="Move “Bedtime” down"] > span[aria-hidden="true"]`: `guardian-house-rules`
- `button[aria-label="Move “Bedtime” up"] > span[aria-hidden="true"]`: `guardian-house-rules`
- `button[aria-label="Move “Dinner” down"] > span[aria-hidden="true"]`: `guardian-house-rules`
- `button[aria-label="Move “Dinner” up"] > span[aria-hidden="true"]`: `guardian-house-rules`
- `button[aria-label="Move “Screen time” down"] > span[aria-hidden="true"]`: `guardian-house-rules`
- `button[aria-label="Move “Sleepovers” up"] > span[aria-hidden="true"]`: `guardian-house-rules`
- `button[title="Checklist"] > span[aria-hidden="true"]`: `overlay-house-rule-editor`
- `button[title="Numbered list"] > span[aria-hidden="true"]`: `overlay-house-rule-editor`
- `button[title="Table"] > span[aria-hidden="true"]`: `overlay-house-rule-editor`
- `span[title="Dose changed"]`: `guardian-visit-summary-print`, `guardian-visit-summary`, `shared-visit-summary`

Element's background color could not be determined because it is overlapped by another element (82):

- `#\32 026-11-11\|Breakfast > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-11\|Dinner > app-meal-picker > .relative > .border-dashed.border-amber-500.pt-4`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-11\|Dinner > app-meal-picker > .relative > .left-2.top-0\.5.text-\[0\.625rem\]`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-11\|Lunch > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-11\|Snack > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-12\|Breakfast > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-12\|Dinner > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-12\|Lunch > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-12\|Snack > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-13\|Breakfast > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-13\|Dinner > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-13\|Lunch > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-13\|Snack > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-14\|Breakfast > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-14\|Dinner > app-meal-picker > .relative > .border-dashed.border-amber-500.pt-4`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-14\|Dinner > app-meal-picker > .relative > .left-2.top-0\.5.text-\[0\.625rem\]`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-14\|Snack > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-15\|Breakfast > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-15\|Dinner > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-15\|Snack > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-16\|Breakfast > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-16\|Dinner > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-16\|Lunch > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-16\|Snack > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-17\|Breakfast > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-17\|Dinner > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-17\|Lunch > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `#\32 026-11-17\|Snack > app-meal-picker > .relative > .min-w-\[9rem\].pl-2.pr-6`: `guardian-mealplan` (desktop-dark, desktop-light)
- `.bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(10) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(1) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(10) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(2) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(10) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(3) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(5) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(1) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(5) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(2) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(5) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(3) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(6) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(1) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(6) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(2) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(6) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(3) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.gap-3:nth-child(1) > .line-through.min-w-0.flex-1`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(2) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(3) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(4) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(1) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(2) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(3) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(4) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(7) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(1) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(7) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(2) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(7) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(3) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(1) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(2) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(3) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(4) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(8) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(1) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(8) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(2) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(8) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(3) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > .mt-4.space-y-3 > .rounded-2xl.py-3.px-4:nth-child(4) > .text-lg.min-w-0.flex-1 > .font-normal.text-sm.text-slate-500`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(1) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(2) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(3) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(4) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(1) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(2) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(3) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(4) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(1) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(2) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(3) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(4) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(7) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(1) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(7) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(2) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(7) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(3) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(8) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(1) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(8) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(2) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(8) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(3) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(8) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(4) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(8) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(8) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(1) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(8) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(8) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(2) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(8) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(8) > .ml-2.space-y-2.border-l-2 > .gap-3:nth-child(3) > .min-w-0.flex-1.gap-2`: `child-calendar` (phone-dark, phone-light)
- `li[data-built-in-key="clock:1"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="49.99999999999999"][y="16"]`: `guardian-flash-cards`
- `li[data-built-in-key="clock:2"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="49.99999999999999"][y="16"]`: `guardian-flash-cards`
- `li[data-built-in-key="clock:3"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="49.99999999999999"][y="16"]`: `guardian-flash-cards`
- `li[data-built-in-key="clock:4"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="49.99999999999999"][y="16"]`: `guardian-flash-cards`

Element's background color could not be determined because it's partially obscured by another element (53):

- `.-translate-x-full`: `guardian-feelings` (phone-dark, phone-light), `shared-feelings` (phone-dark, phone-light)
- `.border-b.border-slate-100.dark\:border-slate-800:nth-child(1) > .tabular-nums.text-right.py-2:nth-child(6)`: `guardian-visit-summary-print` (phone-dark, phone-light), `shared-visit-summary` (phone-dark, phone-light)
- `.border-b.border-slate-100:nth-child(1) > .tabular-nums.text-right.py-2:nth-child(6)`: `guardian-visit-summary` (phone-dark, phone-light)
- `.border-b.tracking-wide > .text-right:nth-child(5)`: `guardian-visit-summary` (phone-dark, phone-light)
- `.border-b.tracking-wide > .text-right:nth-child(6)`: `guardian-visit-summary` (phone-dark, phone-light)
- `.border-b.tracking-wide.uppercase > .text-right:nth-child(5)`: `guardian-visit-summary-print` (phone-dark, phone-light), `shared-visit-summary` (phone-dark, phone-light)
- `.border-b.tracking-wide.uppercase > .text-right:nth-child(6)`: `guardian-visit-summary-print` (phone-dark, phone-light), `shared-visit-summary` (phone-dark, phone-light)
- `.font-normal.normal-case.tracking-normal:nth-child(3)`: `shared-feelings` (phone-dark, phone-light)
- `.font-normal.normal-case.tracking-normal:nth-child(4)`: `shared-feelings` (phone-dark, phone-light)
- `.min-w-\[34rem\] > thead > tr > th:nth-child(5)`: `guardian-visit-summary` (phone-dark, phone-light), `shared-visit-summary` (phone-dark, phone-light)
- `.min-w-\[34rem\] > thead > tr > th:nth-child(6)`: `guardian-visit-summary-print` (phone-dark, phone-light), `guardian-visit-summary` (phone-dark, phone-light), `shared-visit-summary` (phone-dark, phone-light)
- `.normal-case.font-normal.tracking-normal:nth-child(3)`: `guardian-feelings` (phone-dark, phone-light)
- `.normal-case.font-normal.tracking-normal:nth-child(4)`: `guardian-feelings` (phone-dark, phone-light)
- `.p-1.leading-tight.text-center:nth-child(10) > span`: `overlay-icon-picker` (phone-dark, phone-light)
- `.p-1.leading-tight.text-center:nth-child(11) > span`: `overlay-icon-picker` (phone-dark, phone-light)
- `.p-1.leading-tight.text-center:nth-child(12) > span`: `overlay-icon-picker` (phone-dark, phone-light)
- `.p-1.leading-tight.text-center:nth-child(13) > span`: `overlay-icon-picker`
- `.p-1.leading-tight.text-center:nth-child(14) > span`: `overlay-icon-picker`
- `.p-1.leading-tight.text-center:nth-child(15) > span`: `overlay-icon-picker`
- `.p-1.leading-tight.text-center:nth-child(16) > span`: `overlay-icon-picker`
- `.p-1.leading-tight.text-center:nth-child(17) > span`: `overlay-icon-picker`
- `.p-1.leading-tight.text-center:nth-child(18) > span`: `overlay-icon-picker`
- `.p-1.leading-tight.text-center:nth-child(19) > span`: `overlay-icon-picker`
- `.p-1.leading-tight.text-center:nth-child(20) > span`: `overlay-icon-picker`
- `.p-1.leading-tight.text-center:nth-child(21) > span`: `overlay-icon-picker`
- `.p-1.leading-tight.text-center:nth-child(22) > span`: `overlay-icon-picker`
- `.p-1.leading-tight.text-center:nth-child(23) > span`: `overlay-icon-picker`
- `.p-1.leading-tight.text-center:nth-child(24) > span`: `overlay-icon-picker`
- `th:nth-child(7)`: `guardian-visit-summary-print` (phone-dark, phone-light), `guardian-visit-summary` (phone-dark, phone-light), `shared-visit-summary` (phone-dark, phone-light)
- `tr:nth-child(1) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(5) > .dark\:text-amber-100.text-amber-950.bg-amber-100`: `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(1) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(5) > .text-\[10px\].justify-between.items-center > .text-slate-500.dark\:text-slate-400`: `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(1) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(6) > .dark\:text-amber-100.text-amber-950.bg-amber-100`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(1) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(6) > .text-\[10px\].justify-between.items-center > .text-slate-500.dark\:text-slate-400`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(1) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(7) > .dark\:text-amber-100.text-amber-950.bg-amber-100`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(1) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(7) > .text-\[10px\].justify-between.items-center > .text-slate-500.dark\:text-slate-400`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(2) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(5) > .dark\:text-amber-100.text-amber-950.bg-amber-100`: `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(2) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(5) > .text-\[10px\].justify-between.items-center > .text-slate-500.dark\:text-slate-400`: `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(2) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(6) > .dark\:text-amber-100.text-amber-950.bg-amber-100`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(2) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(6) > .text-\[10px\].justify-between.items-center > .text-slate-500.dark\:text-slate-400`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(2) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(7) > .dark\:text-amber-100.text-amber-950.bg-amber-100`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(2) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(7) > .text-\[10px\].justify-between.items-center > .text-slate-500.dark\:text-slate-400`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(3) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(5) > .dark\:text-amber-100.text-amber-950.bg-amber-100`: `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(3) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(5) > .text-\[10px\].justify-between.items-center > .text-slate-500.dark\:text-slate-400`: `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(3) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(6) > .dark\:text-amber-100.text-amber-950.bg-amber-100`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(3) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(6) > .text-\[10px\].justify-between.items-center > .text-slate-500.dark\:text-slate-400`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(3) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(7) > .dark\:text-amber-100.text-amber-950.bg-amber-100`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(3) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(7) > .text-\[10px\].justify-between.items-center > .text-slate-500.dark\:text-slate-400`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(4) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(5) > .dark\:text-amber-100.text-amber-950.bg-amber-100`: `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(4) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(5) > .text-\[10px\].justify-between.items-center > .text-slate-500.dark\:text-slate-400`: `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(4) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(6) > .dark\:text-amber-100.text-amber-950.bg-amber-100`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(4) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(6) > .text-\[10px\].justify-between.items-center > .text-slate-500.dark\:text-slate-400`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(4) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(7) > .dark\:text-amber-100.text-amber-950.bg-amber-100`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)
- `tr:nth-child(4) > .bg-slate-50.dark\:bg-slate-800\/60.rounded-md:nth-child(7) > .text-\[10px\].justify-between.items-center > .text-slate-500.dark\:text-slate-400`: `guardian-visit-summary-print` (phone-dark), `guardian-visit-summary` (phone-dark), `shared-visit-summary` (phone-dark)

Element content is too short to determine if it is actual text content (21):

- `.bg-emerald-400`: `guardian-admin` (desktop-dark, phone-dark), `guardian-babysitters` (desktop-dark, phone-dark), `guardian-calendar-new` (desktop-dark, phone-dark), `guardian-calendar` (desktop-dark, phone-dark), `guardian-dashboard` (desktop-dark, phone-dark), `guardian-feelings` (desktop-dark, phone-dark), `guardian-first-then` (desktop-dark, phone-dark), `guardian-flash-cards` (desktop-dark, phone-dark), `guardian-help` (desktop-dark, phone-dark), `guardian-house-rules` (desktop-dark, phone-dark), `guardian-mealplan-ai-assistant` (desktop-dark, phone-dark), `guardian-mealplan-import` (desktop-dark, phone-dark), `guardian-mealplan` (desktop-dark, phone-dark), `guardian-medicine-effects` (desktop-dark, phone-dark), `guardian-medicine` (desktop-dark, phone-dark), `guardian-night-duty` (desktop-dark, phone-dark), `guardian-onboarding` (desktop-dark, phone-dark), `guardian-pickup` (desktop-dark, phone-dark), `guardian-print-template-editor` (desktop-dark, phone-dark), `guardian-print` (desktop-dark, phone-dark), `guardian-progress` (desktop-dark, phone-dark), `guardian-sleep-diary` (desktop-dark, phone-dark), `guardian-task-library` (desktop-dark, phone-dark), `guardian-transition-warnings` (desktop-dark, phone-dark), `guardian-visit-summaries` (desktop-dark, phone-dark), `guardian-work-locations` (desktop-dark, phone-dark)
- `.border-b.border-slate-100.dark\:border-slate-800:nth-child(1) > .tabular-nums.text-right.pr-3`: `guardian-visit-summary-print` (phone-dark, phone-light), `shared-visit-summary` (phone-dark, phone-light)
- `.border-b.border-slate-100.dark\:border-slate-800:nth-child(2) > .tabular-nums.text-right.pr-3`: `guardian-visit-summary-print` (phone-dark, phone-light), `shared-visit-summary` (phone-dark, phone-light)
- `.border-b.border-slate-100.dark\:border-slate-800:nth-child(2) > .tabular-nums.text-right.py-2:nth-child(6)`: `guardian-visit-summary-print` (phone-dark, phone-light), `shared-visit-summary` (phone-dark, phone-light)
- `.border-b.border-slate-100:nth-child(1) > .tabular-nums.text-right.pr-3`: `guardian-visit-summary` (phone-dark, phone-light)
- `.border-b.border-slate-100:nth-child(2) > .tabular-nums.text-right.pr-3`: `guardian-visit-summary` (phone-dark, phone-light)
- `.border-b.border-slate-100:nth-child(2) > .tabular-nums.text-right.py-2:nth-child(6)`: `guardian-visit-summary` (phone-dark, phone-light)
- `.size-12.bg-emerald-400.place-items-center`: `child-home` (desktop-dark, phone-dark)
- `a[routerlink="/guardian"] > .size-10.place-items-center.grid`: `guardian-visit-summary` (desktop-dark, phone-dark)
- `li[data-built-in-key="clock:1"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="16"][y="50.00000000000001"]`: `guardian-flash-cards`
- `li[data-built-in-key="clock:1"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="50.00000000000001"][y="84"]`: `guardian-flash-cards`
- `li[data-built-in-key="clock:1"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="84"][y="50"]`: `guardian-flash-cards`
- `li[data-built-in-key="clock:2"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="16"][y="50.00000000000001"]`: `guardian-flash-cards`
- `li[data-built-in-key="clock:2"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="50.00000000000001"][y="84"]`: `guardian-flash-cards`
- `li[data-built-in-key="clock:2"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="84"][y="50"]`: `guardian-flash-cards`
- `li[data-built-in-key="clock:3"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="16"][y="50.00000000000001"]`: `guardian-flash-cards`
- `li[data-built-in-key="clock:3"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="50.00000000000001"][y="84"]`: `guardian-flash-cards`
- `li[data-built-in-key="clock:3"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="84"][y="50"]`: `guardian-flash-cards`
- `li[data-built-in-key="clock:4"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="16"][y="50.00000000000001"]`: `guardian-flash-cards`
- `li[data-built-in-key="clock:4"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="50.00000000000001"][y="84"]`: `guardian-flash-cards`
- `li[data-built-in-key="clock:4"] > .flex-wrap.gap-3.flex > .text-sm.dark\:bg-slate-800[data-testid="built-in-example"] > .size-16.shrink-0 > app-clock-face > .size-full[role="img"][viewBox="0 0 100 100"] > text[x="84"][y="50"]`: `guardian-flash-cards`

Element's background color could not be determined because element contains an image node (10):

- `.px-\[0\.4em\].py-\[0\.25em\].leading-snug:nth-child(2) > .bottom-\[0\.25em\].right-\[0\.4em\].text-right`: `guardian-print-sheet`, `guardian-print-template-editor`
- `.px-\[0\.4em\].py-\[0\.25em\].leading-snug:nth-child(2) > .left-\[0\.4em\].top-\[0\.25em\].line-clamp-2`: `guardian-print-sheet`, `guardian-print-template-editor`
- `.px-\[0\.4em\].py-\[0\.25em\].leading-snug:nth-child(3) > .bottom-\[0\.25em\].right-\[0\.4em\].text-right`: `guardian-print-sheet`, `guardian-print-template-editor`
- `.px-\[0\.4em\].py-\[0\.25em\].leading-snug:nth-child(3) > .left-\[0\.4em\].top-\[0\.25em\].line-clamp-2`: `guardian-print-sheet`, `guardian-print-template-editor`
- `.px-\[0\.4em\].py-\[0\.25em\].leading-snug:nth-child(4) > .bottom-\[0\.25em\].right-\[0\.4em\].text-right`: `guardian-print-sheet`, `guardian-print-template-editor`
- `.px-\[0\.4em\].py-\[0\.25em\].leading-snug:nth-child(4) > .left-\[0\.4em\].top-\[0\.25em\].line-clamp-2`: `guardian-print-sheet`, `guardian-print-template-editor`
- `.px-\[0\.4em\].py-\[0\.25em\].leading-snug:nth-child(5) > .bottom-\[0\.25em\].right-\[0\.4em\].text-right`: `guardian-print-sheet`, `guardian-print-template-editor`
- `.px-\[0\.4em\].py-\[0\.25em\].leading-snug:nth-child(5) > .left-\[0\.4em\].top-\[0\.25em\].line-clamp-2`: `guardian-print-sheet`, `guardian-print-template-editor`
- `.px-\[0\.4em\].py-\[0\.25em\].leading-snug:nth-child(6) > .bottom-\[0\.25em\].right-\[0\.4em\].text-right`: `guardian-print-sheet`, `guardian-print-template-editor`
- `.px-\[0\.4em\].py-\[0\.25em\].leading-snug:nth-child(6) > .left-\[0\.4em\].top-\[0\.25em\].line-clamp-2`: `guardian-print-sheet`, `guardian-print-template-editor`

Element's background color could not be determined because it partially overlaps other elements (7):

- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > .mt-4.space-y-3 > .rounded-2xl.py-3.px-4:nth-child(4) > .text-lg.min-w-0.flex-1 > .font-normal.text-sm.text-slate-500`: `child-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(8) > .mt-4.space-y-3 > .rounded-2xl.py-3.px-4:nth-child(6) > .text-lg.min-w-0.flex-1 > .font-normal.text-sm.text-slate-500`: `child-calendar` (phone-dark, phone-light)
- `a[href$="onboarding"]`: `guardian-help` (phone-dark, phone-light)
- `div[aria-label="Crash when it wears off"] > .bg-emerald-700.text-white.pointer-coarse\:min-h-11`: `guardian-medicine-effects`
- `div[aria-label="Irritable"] > .bg-emerald-700.text-white.pointer-coarse\:min-h-11`: `guardian-medicine-effects`
- `div[aria-label="Less appetite"] > .bg-emerald-700.text-white.pointer-coarse\:min-h-11`: `guardian-medicine-effects`
- `div[aria-label="Trouble falling asleep"] > .bg-emerald-700.text-white.pointer-coarse\:min-h-11`: `guardian-medicine-effects`

Element's background color could not be determined due to a background gradient (3):

- `#tonight-title`: `child-home`
- `.font-extrabold`: `child-home`
- `.gap-4.mt-4 > div > .text-slate-600`: `child-home`

Element's background color could not be determined due to a pseudo element (1):

- `.before\:bg-emerald-600 > span`: `guardian-sleep-diary` (phone-dark, phone-light)

## label-content-name-mismatch

[Elements must have their visible text as part of their accessible name](https://dequeuniversity.com/rules/axe/4.14/label-content-name-mismatch) (serious, 204 elements).

Unable to determine if the visible text is part of the accessible name (204):

- `.bg-slate-50.dark\:bg-slate-800.border-slate-200:nth-child(1) > .ml-2.border-l-2.pl-3 > .gap-y-1.gap-x-3.flex-wrap:nth-child(1) > .border-emerald-400.bg-emerald-400[aria-label="Mark not done"]`: `child-home`
- `.bg-slate-50.dark\:bg-slate-800.border-slate-200:nth-child(2) > .ml-2.border-l-2.pl-3 > .gap-y-1.gap-x-3.flex-wrap:nth-child(1) > .border-emerald-400.bg-emerald-400[aria-label="Mark not done"]`: `child-home`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(1) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-l-lg.h-8[aria-label="Make row shorter"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(1) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-r-lg.h-8[aria-label="Make row taller"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(1) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row down"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(1) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row up"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(2) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-l-lg.h-8[aria-label="Make row shorter"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(2) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-r-lg.h-8[aria-label="Make row taller"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(2) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row down"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(2) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row up"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(3) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-l-lg.h-8[aria-label="Make row shorter"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(3) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-r-lg.h-8[aria-label="Make row taller"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(3) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row down"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(3) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row up"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(4) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-l-lg.h-8[aria-label="Make row shorter"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(4) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-r-lg.h-8[aria-label="Make row taller"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(4) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row down"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(4) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row up"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(5) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-l-lg.h-8[aria-label="Make row shorter"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(5) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-r-lg.h-8[aria-label="Make row taller"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(5) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row down"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(5) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row up"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(6) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-l-lg.h-8[aria-label="Make row shorter"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(6) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-r-lg.h-8[aria-label="Make row taller"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(6) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row down"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(6) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row up"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(7) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-l-lg.h-8[aria-label="Make row shorter"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(7) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .gap-1.flex-col.flex:nth-child(4) > app-stepper > fieldset > .rounded-r-lg.h-8[aria-label="Make row taller"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(7) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row down"]`: `guardian-print-template-editor`
- `.bg-slate-50.dark\:bg-slate-800\/50.p-3:nth-child(7) > app-repeatable-row > .gap-2.items-center.flex > .flex-1 > .items-end.gap-3.flex-wrap:nth-child(1) > .pointer-coarse\:gap-4.gap-1.flex > .rounded.px-1\.5[aria-label="Move row up"]`: `guardian-print-template-editor`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 1 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 2 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 3 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 4 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 5 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 1 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 2 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 3 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 4 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 5 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 1 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 2 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 3 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 4 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 5 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 1 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 2 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 3 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 4 star"]`: `child-home`
- `.border-slate-200.dark\:border-slate-800.px-4:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .text-slate-300.dark\:text-slate-600[aria-label="Rate 5 star"]`: `child-home`
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(1) > .justify-between.gap-3 > .gap-2:nth-child(2) > .disabled\:opacity-30.min-h-6[aria-label="Move down"]`: `guardian-task-library`
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(1) > .justify-between.gap-3 > .gap-2:nth-child(2) > .disabled\:opacity-30.min-h-6[aria-label="Move up"]`: `guardian-task-library`
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(2) > .justify-between.gap-3 > .gap-2:nth-child(2) > .disabled\:opacity-30.min-h-6[aria-label="Move down"]`: `guardian-task-library`
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(2) > .justify-between.gap-3 > .gap-2:nth-child(2) > .disabled\:opacity-30.min-h-6[aria-label="Move up"]`: `guardian-task-library`
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(3) > .justify-between.gap-3 > .gap-2:nth-child(2) > .disabled\:opacity-30.min-h-6[aria-label="Move down"]`: `guardian-task-library`
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(3) > .justify-between.gap-3 > .gap-2:nth-child(2) > .disabled\:opacity-30.min-h-6[aria-label="Move up"]`: `guardian-task-library`
- `.gap-3:nth-child(1) > .border-emerald-400.bg-emerald-400.text-white`: `child-calendar`
- `.gap-3:nth-child(2) > .border-emerald-400.bg-emerald-400.text-white`: `child-calendar`
- `.right-4`: `guardian-calendar` (phone-dark, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(1) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(1) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(2) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(3) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 1 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 2 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 3 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 4 star"]`: `child-mealplan`
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > ul > li:nth-child(4) > .mt-3.justify-between.gap-3 > .gap-1 > .leading-none.disabled\:opacity-50[aria-label="Rate 5 star"]`: `child-mealplan`
- `.size-8`: `child-home`
- `button[aria-label="Move “Bedtime” down"]`: `guardian-house-rules`
- `button[aria-label="Move “Bedtime” up"]`: `guardian-house-rules`
- `button[aria-label="Move “Dinner” down"]`: `guardian-house-rules`
- `button[aria-label="Move “Dinner” up"]`: `guardian-house-rules`
- `button[aria-label="Move “Screen time” down"]`: `guardian-house-rules`
- `button[aria-label="Move “Screen time” up"]`: `guardian-house-rules`
- `button[aria-label="Move “Sleepovers” down"]`: `guardian-house-rules`
- `button[aria-label="Move “Sleepovers” up"]`: `guardian-house-rules`
- `button[title="Bold"]`: `overlay-house-rule-editor`
- `button[title="Bulleted list"]`: `overlay-house-rule-editor`
- `button[title="Checklist"]`: `overlay-house-rule-editor`
- `button[title="Link"]`: `overlay-house-rule-editor`
- `button[title="Numbered list"]`: `overlay-house-rule-editor`
- `button[title="Table"]`: `overlay-house-rule-editor`

## region

[All page content should be contained by landmarks](https://dequeuniversity.com/rules/axe/4.14/region) (moderate, 4 elements).

Some page content is not contained by landmarks (4):

- `#kc-header`: `keycloak-login`
- `#password`: `keycloak-login`
- `.form-group:nth-child(1)`: `keycloak-login`
- `label[for="password"]`: `keycloak-login`

## tabindex

[Elements should not have tabindex greater than zero](https://dequeuniversity.com/rules/axe/4.14/tabindex) (serious, 4 elements).

Element has a tabindex greater than 0 (4):

- `#kc-login`: `keycloak-login`
- `#password`: `keycloak-login`
- `#username`: `keycloak-login`
- `button`: `keycloak-login`

## aria-valid-attr-value

[ARIA attributes must conform to valid values](https://dequeuniversity.com/rules/axe/4.14/aria-valid-attr-value) (critical, 2 elements).

ARIA attribute value is ignored while empty: aria-invalid (2):

- `#password`: `keycloak-login`
- `#username`: `keycloak-login`

## landmark-unique

[Landmarks should have a unique role or role/label/title (i.e. accessible name) combination](https://dequeuniversity.com/rules/axe/4.14/landmark-unique) (moderate, 2 elements).

The landmark must have a unique aria-label, aria-labelledby, or title to make landmarks distinguishable (2):

- `.mt-8[aria-labelledby="visit-summary-medicine"]`: `guardian-visit-summary-print`, `guardian-visit-summary`, `shared-visit-summary`
- `.mt-8[aria-labelledby="visit-summary-overview"]`: `guardian-visit-summary-print`, `guardian-visit-summary`, `shared-visit-summary`

## landmark-one-main

[Document should have one main landmark](https://dequeuniversity.com/rules/axe/4.14/landmark-one-main) (moderate, 1 elements).

Document does not have a main landmark (1):

- `html`: `keycloak-login`

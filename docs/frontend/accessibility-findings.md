# Accessibility errors on 2027-01-01

The 199 errors the [accessibility check](accessibility.md) found in its [CI run on pull request #433](https://github.com/kimipsen/buddy/actions/runs/53169054637),
the starting point for [#380](https://github.com/kimipsen/buddy/issues/380). A snapshot: it is not kept up to date. A screen without
variants in parentheses has the error in all four (light and dark, desktop and phone).

## color-contrast

[Elements must meet minimum color contrast ratio thresholds](https://dequeuniversity.com/rules/axe/4.14/color-contrast) (serious, 178 elements).

- `#firstThenFirstHeading`: `child-first-then` (desktop-light, phone-light)
- `.-mx-2.rounded-md:nth-child(11) > .items-start.gap-x-3.gap-y-1 > .order-last.min-w-0.basis-full > .text-slate-400.dark\:text-slate-500`: `guardian-medicine-effects`
- `.-mx-2.rounded-md:nth-child(12) > .gap-3.flex.items-center > .min-w-0.flex-1.text-sm > .text-slate-400.dark\:text-slate-500`: `guardian-sleep-diary` (phone-dark, phone-light)
- `.-mx-2.rounded-md:nth-child(12) > .items-start.gap-x-3.gap-y-1 > .order-last.min-w-0.basis-full > .text-slate-400.dark\:text-slate-500`: `guardian-medicine-effects`
- `.-mx-2.rounded-md:nth-child(13) > .gap-3.flex.items-center > .min-w-0.flex-1.text-sm > .text-slate-400.dark\:text-slate-500`: `guardian-sleep-diary` (phone-dark, phone-light)
- `.-mx-2.rounded-md:nth-child(14) > .gap-3.flex.items-center > .min-w-0.flex-1.text-sm > .text-slate-400.dark\:text-slate-500`: `guardian-sleep-diary` (phone-dark, phone-light)
- `.bg-amber-600`: `guardian-house-rules`
- `.bg-emerald-50.dark\:bg-emerald-950[aria-current="date"] > .gap-3.flex.items-center > .min-w-0.flex-1.text-sm > .text-slate-400.dark\:text-slate-500`: `guardian-sleep-diary` (phone-dark, phone-light)
- `.bg-emerald-50.dark\:bg-emerald-950[aria-current="date"] > .text-slate-400.dark\:text-slate-500[colspan="8"]`: `guardian-sleep-diary` (desktop-dark, desktop-light)
- `.bg-emerald-500`: `guardian-calendar-new`, `guardian-flash-cards`, `guardian-mealplan`, `guardian-mealplan-ai-assistant`, `guardian-mealplan-import`, `guardian-sleep-diary`, `guardian-work-locations`, `overlay-house-rule-editor`
- `.bg-emerald-600`: `guardian-flash-cards`, `guardian-mealplan`, `guardian-medicine-effects`, `guardian-progress`, `guardian-visit-summaries`, `shared-feelings`, `shared-sleep-diary`
- `.bg-slate-50.dark\:bg-slate-800.border-slate-200:nth-child(1) > .ml-2.border-l-2.pl-3 > .gap-y-1.gap-x-3.flex-wrap:nth-child(1) > .line-through.text-slate-400.flex-1`: `child-home` (desktop-light, phone-light)
- `.bg-slate-50.dark\:bg-slate-800.border-slate-200:nth-child(2) > .ml-2.border-l-2.pl-3 > .gap-y-1.gap-x-3.flex-wrap:nth-child(1) > .line-through.text-slate-400.flex-1`: `child-home` (desktop-light, phone-light)
- `.bg-slate-50.dark\:bg-slate-800.py-3:nth-child(6) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `.bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(10) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(4) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(5) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(6) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.bg-slate-950`: `guardian-night-duty` (desktop-dark, phone-dark), `guardian-print-sheet` (desktop-dark, phone-dark), `guardian-print-template-editor` (desktop-dark, phone-dark)
- `.border-emerald-600.bg-emerald-600.text-white:nth-child(3)`: `guardian-transition-warnings` (desktop-light, phone-light)
- `.border-emerald-600.bg-emerald-600.text-white:nth-child(5)`: `guardian-transition-warnings` (desktop-light, phone-light)
- `.border-emerald-600.bg-emerald-600.text-white:nth-child(7)`: `guardian-transition-warnings` (desktop-light, phone-light)
- `.border-red-200.dark\:border-red-800.bg-red-50:nth-child(1) > .text-slate-400.text-xs`: `guardian-dashboard` (desktop-light, phone-light)
- `.border-red-200.dark\:border-red-800.bg-red-50:nth-child(1) > .text-slate-500.dark\:text-slate-400.text-xs`: `guardian-dashboard` (desktop-light, phone-light)
- `.border-red-200.dark\:border-red-800.bg-red-50:nth-child(2) > .text-slate-400.text-xs`: `guardian-dashboard` (desktop-light, phone-light)
- `.border-red-200.dark\:border-red-800.bg-red-50:nth-child(2) > .text-slate-500.dark\:text-slate-400.text-xs`: `guardian-dashboard` (desktop-light, phone-light)
- `.border-slate-100:nth-child(12) > .text-slate-400.dark\:text-slate-500[colspan="8"]`: `guardian-sleep-diary` (desktop-dark, desktop-light)
- `.border-slate-100:nth-child(13) > .text-slate-400.dark\:text-slate-500[colspan="8"]`: `guardian-sleep-diary` (desktop-dark, desktop-light)
- `.border-slate-100:nth-child(14) > .text-slate-400.dark\:text-slate-500[colspan="8"]`: `guardian-sleep-diary` (desktop-dark, desktop-light)
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(1) > .justify-between.gap-3 > .gap-2.text-sm.flex > .text-slate-400`: `guardian-task-library` (desktop-light, phone-light)
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(2) > .justify-between.gap-3 > .gap-2.text-sm.flex > .text-slate-400`: `guardian-task-library` (desktop-light, phone-light)
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(3) > .justify-between.gap-3 > .gap-2.text-sm.flex > .text-slate-400`: `guardian-task-library` (desktop-light, phone-light)
- `.disabled\:bg-slate-300`: `guardian-visit-summary`
- `.flex-wrap > .bg-slate-950.dark\:bg-emerald-600.text-white`: `guardian-mealplan-ai-assistant` (desktop-dark, phone-dark)
- `.flex-wrap > .bg-slate-950.text-white.hover\:bg-slate-800`: `guardian-print` (desktop-dark, phone-dark)
- `.gap-1\.5.bg-slate-950.hover\:bg-slate-800`: `guardian-mealplan` (desktop-dark, phone-dark)
- `.gap-2.text-emerald-700.dark\:text-emerald-400`: `child-first-then` (desktop-light, phone-light)
- `.gap-3:nth-child(1) > .line-through.text-slate-400.min-w-0`: `child-calendar` (desktop-light)
- `.gap-3:nth-child(2) > .line-through.text-slate-400.min-w-0`: `child-calendar` (desktop-light, phone-light)
- `.gap-y-2.gap-x-3.flex-wrap:nth-child(3) > .ml-auto.gap-2 > .bg-emerald-600.text-white.hover\:bg-emerald-500`: `guardian-dashboard`
- `.gap-y-2.gap-x-3.flex-wrap:nth-child(4) > .ml-auto.gap-2 > .bg-emerald-600.text-white.hover\:bg-emerald-500`: `guardian-dashboard`
- `.gap-y-2.gap-x-3.justify-between:nth-child(3) > .ml-auto.gap-2 > .bg-emerald-600.hover\:bg-emerald-500.text-white`: `child-home`
- `.gap-y-2.gap-x-3.justify-between:nth-child(4) > .ml-auto.gap-2 > .bg-emerald-600.hover\:bg-emerald-500.text-white`: `child-home`
- `.hover\:bg-emerald-600`: `child-home`
- `.hover\:bg-slate-800`: `guardian-mealplan-ai-assistant` (desktop-dark, phone-dark)
- `.hover\:text-emerald-800`: `guardian-calendar`
- `.items-end.mt-2.flex-wrap > .bg-slate-950.hover\:bg-slate-800.dark\:bg-emerald-600`: `guardian-work-locations` (desktop-dark, phone-dark)
- `.line-through`: `guardian-dashboard` (desktop-light, phone-light)
- `.max-sm\:hidden`: `guardian-calendar` (desktop-dark)
- `.max-w-2xl`: `guardian-feelings` (desktop-light, phone-light), `guardian-first-then` (desktop-light, phone-light), `guardian-house-rules` (desktop-light, phone-light), `guardian-visit-summaries` (desktop-light, phone-light)
- `.mb-3 > p`: `shared-visit-summary` (desktop-light, phone-light)
- `.mb-4.gap-3.flex-wrap > .bg-emerald-600.hover\:bg-emerald-500.text-white`: `guardian-house-rules`
- `.mb-6 > .hover\:bg-emerald-700.dark\:hover\:bg-emerald-400.bg-emerald-600`: `guardian-visit-summary`
- `.ml-auto > .text-red-600.dark\:text-red-400.hover\:text-red-700`: `guardian-print-template-editor` (desktop-light, phone-light), `guardian-visit-summary` (desktop-light, phone-light)
- `.mt-2.text-slate-500`: `guardian-transition-warnings` (desktop-light, phone-light)
- `.mt-2.text-slate-500.dark\:text-slate-400`: `guardian-flash-cards` (desktop-light, phone-light)
- `.mt-3.flex-wrap.gap-3 > .bg-emerald-600.dark\:bg-emerald-500.hover\:bg-emerald-700`: `guardian-feelings`
- `.mt-4 > .bg-emerald-600.dark\:bg-emerald-500.hover\:bg-emerald-700`: `guardian-sleep-diary`
- `.mt-4.flex-wrap.gap-3 > .bg-emerald-600.dark\:bg-emerald-500.hover\:bg-emerald-700`: `guardian-feelings`
- `.mt-4.gap-3.items-center > .bg-slate-950.hover\:bg-slate-800.dark\:bg-emerald-600`: `guardian-work-locations` (desktop-dark, phone-dark)
- `.mt-5 > .bg-emerald-600.dark\:bg-emerald-500.hover\:bg-emerald-700`: `guardian-sleep-diary`
- `.opacity-60 > .gap-x-3.gap-y-1.flex-wrap > .gap-2 > .whitespace-nowrap.text-slate-500.dark\:text-slate-400`: `guardian-calendar`
- `.opacity-60 > .gap-x-3.gap-y-1.flex-wrap > .text-slate-400.text-xs`: `guardian-calendar`
- `.opacity-60 > .tracking-wide.uppercase.text-xs`: `guardian-first-then`
- `.overflow-hidden > .bg-slate-950.dark\:bg-emerald-600.text-white`: `guardian-calendar` (desktop-dark, phone-dark)
- `.overflow-hidden.gap-3.px-4:nth-child(1) > .text-slate-400.text-xs`: `guardian-dashboard` (desktop-light, phone-light)
- `.overflow-hidden.gap-3.px-4:nth-child(2) > .text-slate-400.text-xs`: `guardian-dashboard` (desktop-light, phone-light)
- `.p-3:nth-child(4) > dl > div:nth-child(1) > dd > app-pickup-cell > .border-dashed.text-slate-400.hover\:text-slate-600`: `guardian-pickup` (phone-light)
- `.p-3:nth-child(4) > dl > div:nth-child(2) > dd > app-pickup-cell > .border-dashed.text-slate-400.hover\:text-slate-600`: `guardian-pickup` (phone-light)
- `.p-3:nth-child(5) > dl > div:nth-child(1) > dd > app-pickup-cell > .border-dashed.text-slate-400.hover\:text-slate-600`: `guardian-pickup` (phone-light)
- `.p-3:nth-child(5) > dl > div:nth-child(2) > dd > app-pickup-cell > .border-dashed.text-slate-400.hover\:text-slate-600`: `guardian-pickup` (phone-light)
- `.pointer-coarse\:min-h-11.pointer-coarse\:px-3.focus\:z-10:nth-child(1)`: `guardian-print-template-editor`, `guardian-task-library`
- `.px-2.py-1\.5.pointer-coarse\:min-h-11:nth-child(2)`: `guardian-visit-summary`
- `.px-\[0\.4em\].py-\[0\.25em\].leading-snug:nth-child(2) > .h-full.flex-col.justify-center > p`: `guardian-print-sheet`, `guardian-print-template-editor`
- `.px-\[0\.4em\].py-\[0\.25em\].leading-snug:nth-child(4) > .h-full.flex-col.justify-center > p`: `guardian-print-sheet`, `guardian-print-template-editor`
- `.px-\[0\.4em\].py-\[0\.25em\].leading-snug:nth-child(5) > .h-full.flex-col.justify-center > p`: `guardian-print-sheet`, `guardian-print-template-editor`
- `.py-3.rounded-lg.px-4:nth-child(4) > .gap-x-3.gap-y-1.flex-wrap > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `.rounded-2xl.py-3.px-4:nth-child(3) > .text-lg.min-w-0.flex-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-2xl.py-3.px-4:nth-child(8) > .text-lg.min-w-0.flex-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(2) > .mt-4.space-y-3 > .rounded-2xl.py-3.px-4:nth-child(6) > .text-lg.min-w-0.flex-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(3) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(3) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(7) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(3) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(8) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(4) > .mt-4.space-y-3 > .rounded-2xl.py-3.px-4:nth-child(4) > .text-lg.min-w-0.flex-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(5) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(6) > .mt-4.space-y-3 > .rounded-2xl.py-3.px-4:nth-child(4) > .text-lg.min-w-0.flex-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(3) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(7) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(7) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(8) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(1) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(8) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(3) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(8) > .mt-4.space-y-3 > .bg-slate-50.dark\:bg-slate-800.rounded-2xl:nth-child(8) > .mb-3.gap-x-2.gap-y-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light, phone-light)
- `.rounded-3xl.border-4.border-emerald-200:nth-child(8) > .mt-4.space-y-3 > .rounded-2xl.py-3.px-4:nth-child(6) > .text-lg.min-w-0.flex-1 > .font-normal.text-slate-400.text-sm`: `child-calendar` (desktop-light)
- `.rounded-3xl.border-4.p-5:nth-child(1) > .bg-emerald-500.text-white.hover\:bg-emerald-400`: `child-rewards`
- `.rounded-3xl.border-4.p-5:nth-child(2) > .bg-emerald-500.text-white.hover\:bg-emerald-400`: `child-rewards`
- `.space-y-4:nth-child(1) > article > .mt-4 > button`: `child-rules`
- `.space-y-4:nth-child(2) > article:nth-child(2) > .mt-4 > button`: `child-rules`
- `.space-y-6 > .text-slate-500.dark\:text-slate-400`: `guardian-help` (desktop-light, phone-light)
- `.text-slate-400`: `overlay-task-picker` (desktop-light, phone-light)
- `.text-slate-400.text-xs:nth-child(5)`: `guardian-calendar` (desktop-light, phone-light)
- `.text-slate-400.text-xs:nth-child(6)`: `guardian-calendar` (desktop-light, phone-light)
- `.text-slate-500`: `login`, `login-session-expired`
- `.text-slate-500.dark\:text-slate-400.max-w-prose`: `guardian-help` (desktop-light, phone-light)
- `.text-white`: `child-focus`
- `.text-xs.uppercase.tracking-wide`: `guardian-sleep-diary-print` (desktop-dark, phone-dark)
- `.tracking-wide.uppercase.text-slate-400`: `guardian-calendar` (desktop-light, phone-light)
- `.underline`: `child-first-then` (desktop-light, phone-light)
- `app-card > .bg-slate-950.hover\:bg-slate-800.dark\:bg-emerald-600`: `guardian-admin` (desktop-dark, phone-dark)
- `app-manage-progress-goals > app-card > .mt-5.gap-3 > .bg-slate-950.hover\:bg-slate-800.dark\:bg-emerald-600`: `guardian-progress` (desktop-dark, phone-dark)
- `app-manage-rewards > app-card > .mt-5.gap-3 > .bg-slate-950.hover\:bg-slate-800.dark\:bg-emerald-600`: `guardian-progress` (desktop-dark, phone-dark)
- `article:nth-child(3) > .mt-4 > button`: `child-rules`
- `article:nth-child(4) > .mt-4 > button`: `child-rules`
- `button`: `guardian-house-rules-print-child`, `guardian-house-rules-print-group`, `guardian-sleep-diary-print`, `guardian-visit-summary-print`, `invite-group` (desktop-dark, phone-dark), `invite-guardian` (desktop-dark, phone-dark), `shared-visit-summary`
- `button[aria-label="Publish “Bedtime”"]`: `guardian-house-rules`
- `button[aria-label="Publish “Sleepovers”"]`: `guardian-house-rules`
- `button[type="submit"]`: `overlay-night-duty-edit` (desktop-dark, phone-dark)
- `div:nth-child(1) > .mt-2.text-slate-500.dark\:text-slate-400`: `guardian-medicine-effects` (desktop-light, phone-light)
- `div:nth-child(1) > .mt-2:nth-child(3)`: `guardian-sleep-diary` (desktop-light, phone-light)
- `div:nth-child(1) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(1) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(1) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(3) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(1) > .space-y-2 > .py-3.rounded-lg.px-4:nth-child(2) > .gap-x-3.gap-y-1.flex-wrap > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(2) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(1) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(2) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(2) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(2) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(4) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(2) > .space-y-2 > .px-4.py-3.gap-2:nth-child(1) > .text-slate-400.text-xs`: `guardian-dashboard` (desktop-light, phone-light)
- `div:nth-child(2) > .space-y-2 > .px-4.py-3.gap-2:nth-child(2) > .text-slate-400.text-xs`: `guardian-dashboard` (desktop-light, phone-light)
- `div:nth-child(3) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(1) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(3) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(2) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(3) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(4) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(3) > .space-y-2 > .py-3.rounded-lg.px-4:nth-child(3) > .gap-x-3.gap-y-1.flex-wrap > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(4) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(1) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(4) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(2) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(5) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(1) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(5) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(3) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(5) > .space-y-2 > .py-3.rounded-lg.px-4:nth-child(2) > .gap-x-3.gap-y-1.flex-wrap > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(6) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(1) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(6) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(2) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(6) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(3) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(7) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(1) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(7) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(2) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(7) > .space-y-2 > .bg-slate-50.dark\:bg-slate-800.py-3:nth-child(4) > .gap-x-2.mb-2.gap-y-1 > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div:nth-child(7) > .space-y-2 > .py-3.rounded-lg.px-4:nth-child(3) > .gap-x-3.gap-y-1.flex-wrap > .text-slate-400.text-xs`: `guardian-calendar` (desktop-light, phone-light)
- `div[aria-label="Calm body (restlessness)"] > .text-white.bg-emerald-500.pointer-coarse\:min-h-11`: `guardian-medicine-effects`
- `div[aria-label="Focus"] > .text-white.bg-emerald-500.pointer-coarse\:min-h-11`: `guardian-medicine-effects`
- `div[aria-label="Impulse control"] > .text-white.bg-emerald-500.pointer-coarse\:min-h-11`: `guardian-medicine-effects`
- `div[aria-label="Link expires after"] > .bg-emerald-500.text-white.pointer-coarse\:min-h-11`: `guardian-feelings`
- `div[aria-label="Mood"] > .text-white.bg-emerald-500.pointer-coarse\:min-h-11`: `guardian-medicine-effects`
- `div[aria-label="Repeats every"] > .bg-emerald-500.text-white.pointer-coarse\:min-h-11`: `guardian-night-duty`
- `div[aria-label="Shape"] > .text-white.bg-emerald-500.px-2`: `child-timer`
- `div[aria-label="Size"] > .text-white.bg-emerald-500.px-2`: `child-timer`
- `div[aria-label="Sound"] > .text-white.bg-emerald-500.px-2`: `child-timer`
- `div[aria-label="This week is"] > .bg-emerald-500.text-white.pointer-coarse\:min-h-11`: `guardian-night-duty`
- `div[aria-label="View"] > .bg-emerald-500.text-white.pointer-coarse\:min-h-11`: `guardian-feelings`
- `div[aria-label="When"] > .bg-emerald-500.text-white.pointer-coarse\:min-h-11`: `guardian-feelings`
- `h4`: `guardian-medicine` (desktop-light, phone-light), `guardian-task-library` (desktop-light, phone-light)
- `header > .text-slate-600`: `guardian-sleep-diary-print` (desktop-dark, phone-dark)
- `label`: `guardian-house-rules` (desktop-light, phone-light)
- `li[aria-current="date"] > .items-start.gap-x-3.gap-y-1 > .order-last.min-w-0.basis-full > .text-slate-400.dark\:text-slate-500`: `guardian-medicine-effects`
- `li[data-night="2026-11-11"] > .dark\:text-slate-300.text-slate-600.font-semibold > .font-normal.text-slate-400.dark\:text-slate-500`: `guardian-night-duty`
- `li[data-night="2026-11-12"] > .dark\:text-slate-300.text-slate-600.font-semibold > .font-normal.text-slate-400.dark\:text-slate-500`: `guardian-night-duty`
- `li[data-night="2026-11-13"] > .dark\:text-slate-300.text-slate-600.font-semibold > .font-normal.text-slate-400.dark\:text-slate-500`: `guardian-night-duty`
- `li[data-night="2026-11-14"] > .dark\:text-slate-300.text-slate-600.font-semibold > .font-normal.text-slate-400.dark\:text-slate-500`: `guardian-night-duty`
- `li[data-night="2026-11-15"] > .dark\:text-slate-300.text-slate-600.font-semibold > .font-normal.text-slate-400.dark\:text-slate-500`: `guardian-night-duty`
- `li[data-night="2026-11-16"] > .dark\:text-slate-300.text-slate-600.font-semibold > .font-normal.text-slate-400.dark\:text-slate-500`: `guardian-night-duty`
- `li[data-night="2026-11-17"] > .dark\:text-slate-300.text-slate-600.font-semibold > .font-normal.text-slate-400.dark\:text-slate-500`: `guardian-night-duty`
- `tr:nth-child(4) > td:nth-child(2) > app-pickup-cell > .border-dashed.text-slate-400.hover\:text-slate-600`: `guardian-pickup` (desktop-light)
- `tr:nth-child(4) > td:nth-child(3) > app-pickup-cell > .border-dashed.text-slate-400.hover\:text-slate-600`: `guardian-pickup` (desktop-light)
- `tr:nth-child(5) > td:nth-child(2) > app-pickup-cell > .border-dashed.text-slate-400.hover\:text-slate-600`: `guardian-pickup` (desktop-light)
- `tr:nth-child(5) > td:nth-child(3) > app-pickup-cell > .border-dashed.text-slate-400.hover\:text-slate-600`: `guardian-pickup` (desktop-light)
- `tr[data-date="2026-10-29"] > .dark\:text-slate-300.text-slate-600 > .text-slate-400.dark\:text-slate-500`: `guardian-feelings`
- `tr[data-date="2026-10-30"] > .dark\:text-slate-300.text-slate-600 > .text-slate-400.dark\:text-slate-500`: `guardian-feelings`
- `tr[data-date="2026-10-31"] > .dark\:text-slate-300.text-slate-600 > .text-slate-400.dark\:text-slate-500`: `guardian-feelings`
- `tr[data-date="2026-11-01"] > .dark\:text-slate-300.text-slate-600 > .text-slate-400.dark\:text-slate-500`: `guardian-feelings`

## label-content-name-mismatch

[Elements must have their visible text as part of their accessible name](https://dequeuniversity.com/rules/axe/4.14/label-content-name-mismatch) (serious, 8 elements).

- `button[aria-label="Friday"]`: `guardian-task-library`
- `button[aria-label="Monday"]`: `guardian-task-library`
- `button[aria-label="Saturday"]`: `guardian-task-library`
- `button[aria-label="Sunday"]`: `guardian-task-library`
- `button[aria-label="Thursday"]`: `guardian-task-library`
- `button[aria-label="Tuesday"]`: `guardian-task-library`
- `button[aria-label="Wednesday"]`: `guardian-task-library`
- `button[title="Numbered list"]`: `overlay-house-rule-editor`

## target-size

[All touch targets must be 24px large, or leave sufficient space](https://dequeuniversity.com/rules/axe/4.14/target-size) (serious, 7 elements).

- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(1) > .justify-between.gap-3 > .gap-2:nth-child(2) > .disabled\:opacity-30.text-slate-500[aria-label="Move down"]`: `guardian-task-library`
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(1) > .justify-between.gap-3 > .gap-2:nth-child(2) > .hover\:text-emerald-800.dark\:hover\:text-emerald-300.text-emerald-700`: `guardian-task-library`
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(2) > .justify-between.gap-3 > .gap-2:nth-child(2) > .disabled\:opacity-30.text-slate-500[aria-label="Move down"]`: `guardian-task-library`
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(2) > .justify-between.gap-3 > .gap-2:nth-child(2) > .disabled\:opacity-30.text-slate-500[aria-label="Move up"]`: `guardian-task-library`
- `.dark\:bg-slate-900.dark\:border-slate-800.px-3:nth-child(2) > .justify-between.gap-3 > .gap-2:nth-child(2) > .hover\:text-emerald-800.dark\:hover\:text-emerald-300.text-emerald-700`: `guardian-task-library`
- `a[routerlink="/guardian/medicine"]`: `guardian-dashboard` (phone-dark, phone-light)
- `a[routerlink="/guardian/medicine/effects"]`: `guardian-dashboard` (phone-dark, phone-light)

## scrollable-region-focusable

[Scrollable region must have keyboard access](https://dequeuniversity.com/rules/axe/4.14/scrollable-region-focusable) (serious, 6 elements).

- `.overflow-x-auto`: `shared-feelings` (phone-dark, phone-light)
- `.overflow-x-auto.mt-2.relative`: `guardian-visit-summary` (phone-dark, phone-light)
- `.overflow-x-auto.mt-3.relative`: `guardian-visit-summary` (phone-dark, phone-light)
- `.relative`: `guardian-sleep-diary-print` (phone-dark, phone-light), `shared-sleep-diary` (phone-dark, phone-light)
- `.relative.overflow-x-auto.mt-2`: `guardian-visit-summary-print` (phone-dark, phone-light), `shared-visit-summary` (phone-dark, phone-light)
- `.relative.overflow-x-auto.mt-3`: `guardian-visit-summary-print` (phone-dark, phone-light), `shared-visit-summary` (phone-dark, phone-light)

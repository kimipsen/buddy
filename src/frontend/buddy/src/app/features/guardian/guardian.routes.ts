import { Routes } from '@angular/router';

import { featureGuard } from '../../core/feature.guard';
import { onboardingEntryGuard } from '../../core/onboarding.guard';
import { GuardianAdmin } from './admin/admin';
import { GuardianBabysitters } from './babysitters/babysitters';
import { GuardianCalendar } from './calendar/calendar';
import { GuardianCalendarNew } from './calendar/new-item/new-item';
import { GuardianDashboard } from './dashboard';
import { GuardianHelp } from './help/help-page';
import { GuardianHouseRules } from './house-rules/house-rules';
import { HouseRulesPrintPage } from './house-rules/print/house-rules-print-page';
import { MealplanAiAssistant } from './mealplan/ai-assistant/ai-assistant';
import { MealplanImport } from './mealplan/import/mealplan-import';
import { GuardianMealplan } from './mealplan/mealplan';
import { GuardianMedicine } from './medicine/medicine';
import { GuardianMedicineEffects } from './medicine/effects/effects';
import { GuardianOnboarding } from './onboarding/onboarding';
import { GuardianPickup } from './pickup/pickup';
import { PrintTemplateEditor } from './print/editor/print-template-editor';
import { GuardianPrint } from './print/print';
import { WeekPlanPrintPage } from './print/sheet/week-plan-print-page';
import { GuardianFlashCards } from './flash-cards/flash-cards';
import { GuardianProgress } from './progress/progress';
import { GuardianShell } from './shell/guardian-shell';
import { GuardianSleepDiary } from './sleep-diary/sleep-diary';
import { GuardianFeelings } from './feelings/feelings';
import { GuardianFirstThen } from './first-then/first-then';
import { GuardianTransitionWarnings } from './transition-warnings/transition-warnings';
import { GuardianTaskLibrary } from './task-library/task-library';
import { GuardianVisitSummaries } from './visit-summaries/visit-summaries';
import { SleepDiaryPrintPage } from './sleep-diary/print/sleep-diary-print-page';
import { VisitSummaryPrintPage } from './visit-summaries/print/visit-summary-print-page';
import { VisitSummaryPage } from './visit-summaries/summary/visit-summary-page';
import { GuardianWorkLocations } from './work-locations/work-locations';
import { GuardianNightDuty } from './night-duty/night-duty';

export const GUARDIAN_ROUTES: Routes = [
  // Outside GuardianShell on purpose: no navigation, header or padding may end up on paper. Listed
  // before the shell route so its '' + children can't claim the path first.
  {
    path: 'print/sheet/:templateId',
    component: WeekPlanPrintPage,
    canActivate: [featureGuard('printing')],
  },
  // The house rules printouts, outside the shell for the same reason. They read the rules, not the
  // week-plan templates, so they belong to houseRules rather than printing.
  {
    path: 'house-rules/print/children/:childId',
    component: HouseRulesPrintPage,
    canActivate: [featureGuard('houseRules')],
    data: { printScope: 'child' },
  },
  {
    path: 'house-rules/print/groups/:groupId',
    component: HouseRulesPrintPage,
    canActivate: [featureGuard('houseRules')],
    data: { printScope: 'group' },
  },
  // The doctor visit summary's A4 printout, outside the shell for the same reason.
  {
    path: 'visit-summaries/print/:childId/:summaryId',
    component: VisitSummaryPrintPage,
    canActivate: [featureGuard('visitSummaries')],
  },
  // The sleep diary's A4 printout for a chosen period, outside the shell for the same reason.
  {
    path: 'sleep-diary/print/:childId',
    component: SleepDiaryPrintPage,
    canActivate: [featureGuard('sleepDiary')],
  },
  {
    path: '',
    component: GuardianShell,
    children: [
      // The home is where a guardian with nothing set up yet is sent into the guide.
      {
        path: '',
        component: GuardianDashboard,
        canActivate: [onboardingEntryGuard],
        data: { helpTopic: 'dashboard' },
      },
      // The guide has its own steps and finish button: no tab bar to wander off through.
      { path: 'onboarding', component: GuardianOnboarding, data: { hideTabBar: true } },
      {
        path: 'mealplan',
        canActivate: [featureGuard('mealplans')],
        component: GuardianMealplan,
        data: { helpTopic: 'mealPlans' },
      },
      {
        path: 'mealplan/ai-assistant',
        canActivate: [featureGuard('mealplanAiAssistant')],
        component: MealplanAiAssistant,
        data: { helpTopic: 'mealPlans' },
      },
      {
        path: 'mealplan/import',
        canActivate: [featureGuard('mealplanImport')],
        component: MealplanImport,
        data: { helpTopic: 'mealPlans' },
      },
      {
        path: 'medicine',
        canActivate: [featureGuard('medicines')],
        component: GuardianMedicine,
        data: { helpTopic: 'medicine' },
      },
      {
        path: 'medicine/effects',
        canActivate: [featureGuard('medicines')],
        component: GuardianMedicineEffects,
        data: { helpTopic: 'medicine' },
      },
      {
        path: 'sleep-diary',
        canActivate: [featureGuard('sleepDiary')],
        component: GuardianSleepDiary,
        data: { helpTopic: 'sleepDiary' },
      },
      {
        path: 'feelings',
        canActivate: [featureGuard('feelings')],
        component: GuardianFeelings,
        data: { helpTopic: 'feelings' },
      },
      {
        path: 'visit-summaries',
        canActivate: [featureGuard('visitSummaries')],
        component: GuardianVisitSummaries,
        data: { helpTopic: 'visitSummaries' },
      },
      {
        path: 'visit-summaries/:childId/:summaryId',
        canActivate: [featureGuard('visitSummaries')],
        component: VisitSummaryPage,
        data: { helpTopic: 'visitSummaries' },
      },
      {
        path: 'transition-warnings',
        canActivate: [featureGuard('transitionWarnings')],
        component: GuardianTransitionWarnings,
        data: { helpTopic: 'transitionWarnings' },
      },
      {
        path: 'first-then',
        canActivate: [featureGuard('firstThen')],
        component: GuardianFirstThen,
        data: { helpTopic: 'firstThen' },
      },
      {
        path: 'house-rules',
        canActivate: [featureGuard('houseRules')],
        component: GuardianHouseRules,
        data: { helpTopic: 'houseRules' },
      },
      {
        path: 'progress',
        canActivate: [featureGuard('progress')],
        component: GuardianProgress,
        data: { helpTopic: 'progress' },
      },
      {
        path: 'flash-cards',
        canActivate: [featureGuard('flashCards')],
        component: GuardianFlashCards,
        data: { helpTopic: 'flashCards' },
      },
      {
        path: 'pickup',
        canActivate: [featureGuard('pickups')],
        component: GuardianPickup,
        data: { helpTopic: 'pickup' },
      },
      {
        path: 'babysitters',
        canActivate: [featureGuard('babysitters')],
        component: GuardianBabysitters,
        data: { helpTopic: 'babysitters' },
      },
      {
        path: 'work-locations',
        canActivate: [featureGuard('workLocations')],
        component: GuardianWorkLocations,
        data: { helpTopic: 'workLocations' },
      },
      {
        path: 'night-duty',
        canActivate: [featureGuard('nightDuty')],
        component: GuardianNightDuty,
        data: { helpTopic: 'nightDuty' },
      },
      {
        path: 'print',
        canActivate: [featureGuard('printing')],
        component: GuardianPrint,
        data: { helpTopic: 'print' },
      },
      {
        path: 'print/templates/:templateId',
        canActivate: [featureGuard('printing')],
        component: PrintTemplateEditor,
        data: { helpTopic: 'print' },
      },
      {
        path: 'calendar',
        component: GuardianCalendar,
        data: { helpTopic: 'calendar' },
      },
      {
        path: 'calendar/new',
        component: GuardianCalendarNew,
        data: { helpTopic: 'calendar' },
      },
      {
        path: 'task-library',
        canActivate: [featureGuard('taskLibrary')],
        component: GuardianTaskLibrary,
        data: { helpTopic: 'taskLibrary' },
      },
      {
        path: 'admin',
        component: GuardianAdmin,
        data: { helpTopic: 'admin' },
      },
      // Every help topic on one page; it has no page help of its own.
      { path: 'help', component: GuardianHelp, canActivate: [featureGuard('help')] },
    ],
  },
];

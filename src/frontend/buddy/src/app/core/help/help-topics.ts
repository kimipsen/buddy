import { HelpTopic } from './help-topic';

// Every help topic, in the order the help page lists them. A guardian route names its topic in
// `data.helpTopic`; src/app/help-coverage.spec.ts keeps routes, this list and the `help`
// translations in step.
export const HELP_TOPICS: readonly HelpTopic[] = [
  {
    id: 'dashboard',
    sections: [
      { id: 'overview' },
      { id: 'tasks' },
      { id: 'medicine', feature: 'medicines' },
      { id: 'meals', feature: 'mealplans' },
      { id: 'pickups', feature: 'pickups' },
      { id: 'stars', feature: 'progress' },
      { id: 'printWeek', feature: 'printing' },
    ],
    related: ['calendar', 'medicine', 'mealPlans', 'pickup'],
    link: '/guardian/onboarding',
  },
  {
    id: 'calendar',
    sections: [
      { id: 'views' },
      { id: 'ownership' },
      { id: 'addItem', steps: 5 },
      { id: 'changeItems' },
      { id: 'subscribe', steps: 4 },
    ],
    related: ['taskLibrary', 'groupsAndSharing', 'admin'],
  },
  {
    id: 'taskLibrary',
    feature: 'taskLibrary',
    sections: [
      { id: 'templates' },
      { id: 'buildTemplate', steps: 4 },
      { id: 'schedule', steps: 4 },
      { id: 'packingLists' },
      { id: 'archive' },
    ],
    related: ['calendar'],
  },
  {
    id: 'mealPlans',
    feature: 'mealplans',
    sections: [
      { id: 'planWeek', steps: 3 },
      { id: 'aiAssistant', steps: 4, feature: 'mealplanAiAssistant' },
      { id: 'importPlans', steps: 4, feature: 'mealplanImport' },
      { id: 'calendarLink' },
    ],
    related: ['dashboard', 'groupsAndSharing', 'print'],
  },
  {
    id: 'medicine',
    feature: 'medicines',
    sections: [
      { id: 'addSchedule', steps: 4 },
      { id: 'doseTimes' },
      { id: 'doseStatus' },
      { id: 'effectNotes', steps: 3 },
    ],
    related: ['dashboard', 'groupsAndSharing'],
  },
  {
    id: 'sleepDiary',
    feature: 'sleepDiary',
    sections: [
      { id: 'logNight', steps: 3 },
      { id: 'hygieneNotes' },
      { id: 'shareWithDoctor', steps: 3 },
      { id: 'printDiary', steps: 3 },
    ],
    related: ['medicine'],
  },
  {
    id: 'feelings',
    feature: 'feelings',
    sections: [
      { id: 'childCheckIn', steps: 3 },
      { id: 'trend' },
      { id: 'settings' },
      { id: 'shareWithDoctor', steps: 3 },
    ],
    related: ['sleepDiary', 'medicine'],
  },
  {
    id: 'visitSummaries',
    feature: 'visitSummaries',
    sections: [{ id: 'prepare', steps: 4 }, { id: 'whatItShows' }, { id: 'share', steps: 3 }],
    related: ['sleepDiary', 'medicine', 'feelings'],
    link: '/guardian/visit-summaries',
  },
  {
    id: 'houseRules',
    feature: 'houseRules',
    sections: [
      { id: 'whereRulesLive' },
      { id: 'writeRule', steps: 4 },
      { id: 'reading' },
      { id: 'print' },
    ],
    related: ['groupsAndSharing'],
  },
  {
    id: 'progress',
    feature: 'progress',
    sections: [
      { id: 'earnStars' },
      { id: 'rewards', steps: 4 },
      { id: 'goalPosts', steps: 4 },
      { id: 'milestones' },
    ],
    related: ['calendar', 'taskLibrary'],
  },
  {
    id: 'flashCards',
    feature: 'flashCards',
    sections: [{ id: 'makeSets', steps: 4 }, { id: 'chooseForChild', steps: 4 }, { id: 'history' }],
    related: ['progress', 'taskLibrary'],
  },
  {
    id: 'transitionWarnings',
    feature: 'transitionWarnings',
    sections: [{ id: 'turnOn', steps: 3 }, { id: 'exceptions' }, { id: 'quietHours' }],
    related: ['calendar', 'taskLibrary', 'pickup'],
  },
  {
    id: 'firstThen',
    feature: 'firstThen',
    sections: [{ id: 'setBoard', steps: 4 }, { id: 'childSide' }, { id: 'endBoard' }],
    related: ['taskLibrary', 'progress'],
  },
  {
    id: 'pickup',
    feature: 'pickups',
    sections: [
      { id: 'planSlot', steps: 4 },
      { id: 'whoTakesCare' },
      { id: 'babysitter', feature: 'babysitters' },
      { id: 'changeOrClear' },
      { id: 'whereItShows' },
      { id: 'onPrint', feature: 'printing' },
    ],
    related: ['babysitters', 'dashboard', 'print'],
  },
  {
    id: 'babysitters',
    feature: 'babysitters',
    sections: [{ id: 'addBabysitter', steps: 3 }, { id: 'useInPickups' }, { id: 'editOrRemove' }],
    related: ['pickup', 'print'],
  },
  {
    id: 'nightDuty',
    feature: 'nightDuty',
    sections: [
      { id: 'fixedSchedule', steps: 4 },
      { id: 'changeANight' },
      { id: 'switchNights', steps: 3 },
      { id: 'whereItShows' },
    ],
    related: ['pickup', 'babysitters', 'print'],
  },
  {
    id: 'workLocations',
    feature: 'workLocations',
    sections: [
      { id: 'addLocations', steps: 4 },
      { id: 'weeklyPattern', steps: 4 },
      { id: 'exceptions' },
      { id: 'whyItMatters' },
    ],
    related: ['print'],
  },
  {
    id: 'print',
    feature: 'printing',
    sections: [
      { id: 'printWeekPlan', steps: 4 },
      { id: 'createTemplate', steps: 3 },
      { id: 'templateRows' },
      { id: 'colorsAndSaving' },
    ],
    related: [
      'workLocations',
      'babysitters',
      'pickup',
      'mealPlans',
      'calendar',
      'groupsAndSharing',
    ],
  },
  {
    id: 'groupsAndSharing',
    sections: [
      { id: 'groups' },
      { id: 'addMembers', steps: 4 },
      { id: 'permissions' },
      { id: 'mealplanPermissions', feature: 'mealplans' },
      { id: 'shareMealPlan', feature: 'mealplans' },
      { id: 'shareMedicine', feature: 'medicines' },
      { id: 'guardianVsGroup' },
    ],
    related: ['calendar', 'admin', 'mealPlans', 'medicine'],
  },
  {
    id: 'admin',
    sections: [
      { id: 'account' },
      { id: 'children', steps: 4 },
      { id: 'groupsAndCalendars' },
      { id: 'aiAssistant', steps: 4, feature: 'mealplanAiAssistant' },
    ],
    related: ['groupsAndSharing', 'calendar', 'mealPlans'],
  },
];

export function findHelpTopic(id: unknown): HelpTopic | undefined {
  return HELP_TOPICS.find((topic) => topic.id === id);
}

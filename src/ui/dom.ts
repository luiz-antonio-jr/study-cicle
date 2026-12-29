import type { StepName } from '../domain/types';

export interface AppElements {
  appShell: HTMLElement;
  reorderStatus: HTMLElement;
  profileSwitcher: HTMLElement;
  btnProfileSwitcher: HTMLButtonElement;
  profileSwitcherName: HTMLElement;
  profileSwitcherMenu: HTMLElement;
  profileSwitcherList: HTMLElement;
  btnManageProfiles: HTMLButtonElement;
  btnOpenBackup: HTMLButtonElement;
  stepper: HTMLElement;
  stepNavButtons: NodeListOf<HTMLButtonElement>;
  headerActions: HTMLElement;
  btnNavDashboard: HTMLButtonElement;
  btnNavEvolution: HTMLButtonElement;
  btnHeaderEdit: HTMLButtonElement;
  btnThemeToggle: HTMLButtonElement;
  iconThemeMoon: SVGElement;
  iconThemeSun: SVGElement;
  themeToggleLabel: HTMLElement;

  sections: Record<StepName, HTMLElement>;

  // Step 1
  hoursForm: HTMLFormElement;
  weeklyHoursInput: HTMLInputElement;
  hoursError: HTMLElement;
  presetChips: NodeListOf<HTMLButtonElement>;
  hoursRestWeekdayButtons: NodeListOf<HTMLButtonElement>;
  hoursRestHint: HTMLElement;
  btnOpenImportSyllabus: HTMLButtonElement;

  // Step 1B: Import Syllabus
  importHoursDisplay: HTMLElement;
  btnImportChangeHours: HTMLButtonElement;
  btnCopySyllabusPrompt: HTMLButtonElement;
  importCopyStatus: HTMLElement;
  importPromptPreview: HTMLElement;
  syllabusJsonInput: HTMLTextAreaElement;
  syllabusJsonFile: HTMLInputElement;
  btnUploadSyllabusJson: HTMLButtonElement;
  btnClearSyllabusJson: HTMLButtonElement;
  btnParseSyllabusJson: HTMLButtonElement;
  syllabusImportError: HTMLElement;
  syllabusImportWarnings: HTMLElement;
  syllabusPreviewSection: HTMLElement;
  syllabusTargetInfo: HTMLElement;
  syllabusDraftName: HTMLInputElement;
  syllabusPreviewSummary: HTMLElement;
  btnPreviewSelectAll: HTMLButtonElement;
  btnPreviewDeselectAll: HTMLButtonElement;
  syllabusPreviewList: HTMLElement;
  syllabusConfirmError: HTMLElement;
  btnImportBackHours: HTMLButtonElement;
  btnConfirmSyllabusImport: HTMLButtonElement;

  // Step 2
  setupHoursDisplay: HTMLElement;
  btnChangeHours: HTMLButtonElement;
  btnOpenCycleConfig: HTMLButtonElement;
  subjectForm: HTMLFormElement;
  subjectNameInput: HTMLInputElement;
  addDifficultyButtons: NodeListOf<HTMLButtonElement>;
  addWeightButtons: NodeListOf<HTMLButtonElement>;
  addColorControl: HTMLElement;
  subjectError: HTMLElement;
  setupSubjectCount: HTMLElement;
  setupTotalPreview: HTMLElement;
  setupSubjectsEmpty: HTMLElement;
  setupSubjectsList: HTMLOListElement;
  btnBackToHours: HTMLButtonElement;
  btnGoDashboard: HTMLButtonElement;

  // Step 3
  btnDashboardEditHours: HTMLButtonElement;
  kpiWeeklyGoal: HTMLElement;
  kpiGoalMeta: HTMLElement;
  kpiStudiedPercent: HTMLElement;
  kpiStudiedTime: HTMLElement;
  kpiStudiedBar: HTMLElement;
  kpiSubjectCount: HTMLElement;
  kpiPomodoroTotal: HTMLElement;
  kpiStreakCard: HTMLElement;
  kpiStreakBadge: HTMLElement;
  kpiStreakValue: HTMLElement;
  kpiStreakMeta: HTMLElement;
  distributionBar: HTMLElement;
  distributionLegend: HTMLElement;
  btnDashboardCycleConfig: HTMLButtonElement;
  nextSubjectCallout: HTMLElement;
  nextSubjectDot: HTMLElement;
  nextSubjectName: HTMLElement;
  nextSubjectMeta: HTMLElement;
  btnNextSubjectStudy: HTMLButtonElement;
  cycleCompleteBanner: HTMLElement;
  btnBannerReplan: HTMLButtonElement;
  btnBannerResetWeek: HTMLButtonElement;
  dashboardSubjectsList: HTMLElement;
  btnEditCycle: HTMLButtonElement;
  btnResetWeek: HTMLButtonElement;

  // Step 4: Evolution
  evoProfileFilter: HTMLSelectElement;
  evoKpiToday: HTMLElement;
  evoKpiTodayMeta: HTMLElement;
  evoKpiWeek: HTMLElement;
  evoKpiWeekPercent: HTMLElement;
  evoKpiWeekBar: HTMLElement;
  evoKpiMonth: HTMLElement;
  evoKpiMonthMeta: HTMLElement;
  evoKpiStreakCard: HTMLElement;
  evoKpiStreakBadge: HTMLElement;
  evoKpiStreakValue: HTMLElement;
  evoKpiStreakMeta: HTMLElement;
  btnEvoPrevMonth: HTMLButtonElement;
  evoCalendarMonthLabel: HTMLElement;
  btnEvoNextMonth: HTMLButtonElement;
  btnEvoToday: HTMLButtonElement;
  evoRestWeekdayButtons: NodeListOf<HTMLButtonElement>;
  evoCalendarGrid: HTMLElement;
  evoSelectedDayTitle: HTMLElement;
  evoSelectedDayTotal: HTMLElement;
  evoDayRestBar: HTMLElement;
  evoSelectedDayRestBadge: HTMLElement;
  evoSelectedDayRestHint: HTMLElement;
  btnEvoPinRestDay: HTMLButtonElement;
  btnEvoToggleRestDay: HTMLButtonElement;
  evoSelectedDayContent: HTMLElement;
  btnEvoDetailPrev: HTMLButtonElement;
  btnEvoDetailNext: HTMLButtonElement;
  evoDayChartButtons: NodeListOf<HTMLButtonElement>;
  evoPeriodSubtitle: HTMLElement;
  evoPeriodTotal: HTMLElement;
  evoScopeButtons: NodeListOf<HTMLButtonElement>;
  evoPeriodChartButtons: NodeListOf<HTMLButtonElement>;
  evoSubjectTotals: HTMLElement;
  evoRecentSessions: HTMLElement;
  btnEvoBackDashboard: HTMLButtonElement;
  btnWipeAllData: HTMLButtonElement;

  // Pomodoro Modal
  pomoModal: HTMLElement;
  pomoDialog: HTMLElement;
  pomoSubjectDot: HTMLElement;
  pomoSubjectName: HTMLElement;
  pomoSubjectDifficulty: HTMLElement;
  pomoSubjectWeight: HTMLElement;
  pomoSubjectProgress: HTMLElement;
  btnPomoSound: HTMLButtonElement;
  iconSoundOn: SVGElement;
  iconSoundOff: SVGElement;
  btnPomoSettings: HTMLButtonElement;
  pomoSettingsPanel: HTMLElement;
  pomoPresetButtons: NodeListOf<HTMLButtonElement>;
  cfgFocusMin: HTMLInputElement;
  cfgShortMin: HTMLInputElement;
  cfgLongMin: HTMLInputElement;
  cfgPomoNotifications: HTMLInputElement;
  pomoNotificationsStatus: HTMLElement;
  btnTestPomoSound: HTMLButtonElement;
  btnSavePomoConfig: HTMLButtonElement;
  btnPomoClose: HTMLButtonElement;

  pomoUnsavedBar: HTMLElement;
  pomoUnsavedText: HTMLElement;
  btnUnsavedSave: HTMLButtonElement;
  btnUnsavedDiscard: HTMLButtonElement;
  btnUnsavedContinue: HTMLButtonElement;

  pomoTabs: NodeListOf<HTMLButtonElement>;
  pomoRingProgress: SVGCircleElement;
  pomoOvertimeBadge: HTMLElement;
  pomoClock: HTMLElement;
  pomoStatus: HTMLElement;
  pomoSessionCount: HTMLElement;

  pomoCompleteBanner: HTMLElement;
  pomoCompleteText: HTMLElement;
  btnPomoNextAction: HTMLButtonElement;

  btnPomoReset: HTMLButtonElement;
  btnPomoToggle: HTMLButtonElement;
  btnPomoSaveExit: HTMLButtonElement;
  pomoChecklistContainer: HTMLElement;

  // Cycle Config Modal
  cycleConfigModal: HTMLElement;
  cycleConfigForm: HTMLFormElement;
  btnCloseCycleConfig: HTMLButtonElement;
  cfgDiffEasy: HTMLInputElement;
  cfgDiffMedium: HTMLInputElement;
  cfgDiffHard: HTMLInputElement;
  cfgWeight1: HTMLInputElement;
  cfgWeight2: HTMLInputElement;
  cfgWeight3: HTMLInputElement;
  cfgWeight4: HTMLInputElement;
  cfgWeight5: HTMLInputElement;
  cycleConfigError: HTMLElement;
  cycleConfigStatus: HTMLElement;
  btnResetCycleConfig: HTMLButtonElement;
  btnCancelCycleConfig: HTMLButtonElement;
  btnApplyCycleConfig: HTMLButtonElement;

  // Rest Weekday Confirmation Modal
  restWeekdayModal: HTMLElement;
  restWeekdayModalTitle: HTMLElement;
  restWeekdayModalDesc: HTMLElement;
  btnCloseRestWeekday: HTMLButtonElement;
  restWeekdayWarningTitle: HTMLElement;
  restWeekdayImpact: HTMLElement;
  restWeekdayNote: HTMLElement;
  btnCancelRestWeekday: HTMLButtonElement;
  btnRestWeekdayAll: HTMLButtonElement;
  btnRestWeekdayFutureOnly: HTMLButtonElement;

  // Reset Week Confirmation Modal
  resetWeekModal: HTMLElement;
  btnCloseResetWeek: HTMLButtonElement;
  btnCancelReset: HTMLButtonElement;
  btnConfirmReset: HTMLButtonElement;

  // Wipe All Data Confirmation Modal
  wipeDataModal: HTMLElement;
  btnCloseWipeData: HTMLButtonElement;
  btnCancelWipeData: HTMLButtonElement;
  btnConfirmWipeData: HTMLButtonElement;

  // Cycle Complete Celebration Modal
  cycleCompleteModal: HTMLElement;
  btnCloseCycleComplete: HTMLButtonElement;
  cycleCompleteStudied: HTMLElement;
  cycleCompleteSubjects: HTMLElement;
  cycleCompleteStreak: HTMLElement;
  btnCycleCompleteLater: HTMLButtonElement;
  btnCycleCompleteReplan: HTMLButtonElement;
  btnCycleCompleteReset: HTMLButtonElement;

  // Profile Manager Modal
  profileManagerModal: HTMLElement;
  btnCloseProfileManager: HTMLButtonElement;
  btnDoneProfileManager: HTMLButtonElement;
  createProfileForm: HTMLFormElement;
  newProfileNameInput: HTMLInputElement;
  btnCreateProfile: HTMLButtonElement;
  profileManagerError: HTMLElement;
  profileManagerStatus: HTMLElement;
  profileManagerList: HTMLElement;

  // Backup & Merge Modal
  backupModal: HTMLElement;
  btnCloseBackup: HTMLButtonElement;
  btnDoneBackup: HTMLButtonElement;
  btnExportBackup: HTMLButtonElement;
  btnImportBackup: HTMLButtonElement;
  backupFileInput: HTMLInputElement;
  backupError: HTMLElement;
  backupStatus: HTMLElement;
  backupMergePreview: HTMLElement;
  backupPreviewMeta: HTMLElement;
  backupPreviewList: HTMLElement;
  btnCancelBackupMerge: HTMLButtonElement;
  btnConfirmBackupMerge: HTMLButtonElement;
}

function getById<T extends Element>(root: ParentNode, id: string): T {
  const el =
    root instanceof Document ? root.getElementById(id) : root.querySelector(`#${CSS.escape(id)}`);
  if (!el) {
    throw new Error(`Required DOM element not found: #${id}`);
  }
  return el as T;
}

function queryRequired<T extends Element>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) {
    throw new Error(`Required DOM element not found: ${selector}`);
  }
  return el;
}

export function queryAppElements(root: Document = document): AppElements {
  return {
    appShell: queryRequired<HTMLElement>(root, '.app-shell'),
    reorderStatus: getById<HTMLElement>(root, 'reorder-status'),
    profileSwitcher: getById<HTMLElement>(root, 'profile-switcher'),
    btnProfileSwitcher: getById<HTMLButtonElement>(root, 'btn-profile-switcher'),
    profileSwitcherName: getById<HTMLElement>(root, 'profile-switcher-name'),
    profileSwitcherMenu: getById<HTMLElement>(root, 'profile-switcher-menu'),
    profileSwitcherList: getById<HTMLElement>(root, 'profile-switcher-list'),
    btnManageProfiles: getById<HTMLButtonElement>(root, 'btn-manage-profiles'),
    btnOpenBackup: getById<HTMLButtonElement>(root, 'btn-open-backup'),
    stepper: getById<HTMLElement>(root, 'stepper'),
    stepNavButtons: root.querySelectorAll<HTMLButtonElement>('[data-step-nav]'),
    headerActions: getById<HTMLElement>(root, 'header-actions'),
    btnNavDashboard: getById<HTMLButtonElement>(root, 'btn-nav-dashboard'),
    btnNavEvolution: getById<HTMLButtonElement>(root, 'btn-nav-evolution'),
    btnHeaderEdit: getById<HTMLButtonElement>(root, 'btn-header-edit'),
    btnThemeToggle: getById<HTMLButtonElement>(root, 'btn-theme-toggle'),
    iconThemeMoon: getById<SVGElement>(root, 'icon-theme-moon'),
    iconThemeSun: getById<SVGElement>(root, 'icon-theme-sun'),
    themeToggleLabel: getById<HTMLElement>(root, 'theme-toggle-label'),

    sections: {
      hours: getById<HTMLElement>(root, 'step-hours'),
      subjects: getById<HTMLElement>(root, 'step-subjects'),
      dashboard: getById<HTMLElement>(root, 'step-dashboard'),
      evolution: getById<HTMLElement>(root, 'step-evolution'),
      'import-syllabus': getById<HTMLElement>(root, 'step-import-syllabus'),
    },

    hoursForm: getById<HTMLFormElement>(root, 'hours-form'),
    weeklyHoursInput: getById<HTMLInputElement>(root, 'weekly-hours-input'),
    hoursError: getById<HTMLElement>(root, 'hours-error'),
    presetChips: root.querySelectorAll<HTMLButtonElement>('[data-hours-preset]'),
    hoursRestWeekdayButtons: root.querySelectorAll<HTMLButtonElement>(
      '#hours-rest-weekdays [data-rest-weekday]',
    ),
    hoursRestHint: getById<HTMLElement>(root, 'hours-rest-hint'),
    btnOpenImportSyllabus: getById<HTMLButtonElement>(root, 'btn-open-import-syllabus'),

    importHoursDisplay: getById<HTMLElement>(root, 'import-hours-display'),
    btnImportChangeHours: getById<HTMLButtonElement>(root, 'btn-import-change-hours'),
    btnCopySyllabusPrompt: getById<HTMLButtonElement>(root, 'btn-copy-syllabus-prompt'),
    importCopyStatus: getById<HTMLElement>(root, 'import-copy-status'),
    importPromptPreview: getById<HTMLElement>(root, 'import-prompt-preview'),
    syllabusJsonInput: getById<HTMLTextAreaElement>(root, 'syllabus-json-input'),
    syllabusJsonFile: getById<HTMLInputElement>(root, 'syllabus-json-file'),
    btnUploadSyllabusJson: getById<HTMLButtonElement>(root, 'btn-upload-syllabus-json'),
    btnClearSyllabusJson: getById<HTMLButtonElement>(root, 'btn-clear-syllabus-json'),
    btnParseSyllabusJson: getById<HTMLButtonElement>(root, 'btn-parse-syllabus-json'),
    syllabusImportError: getById<HTMLElement>(root, 'syllabus-import-error'),
    syllabusImportWarnings: getById<HTMLElement>(root, 'syllabus-import-warnings'),
    syllabusPreviewSection: getById<HTMLElement>(root, 'syllabus-preview-section'),
    syllabusTargetInfo: getById<HTMLElement>(root, 'syllabus-target-info'),
    syllabusDraftName: getById<HTMLInputElement>(root, 'syllabus-draft-name'),
    syllabusPreviewSummary: getById<HTMLElement>(root, 'syllabus-preview-summary'),
    btnPreviewSelectAll: getById<HTMLButtonElement>(root, 'btn-preview-select-all'),
    btnPreviewDeselectAll: getById<HTMLButtonElement>(root, 'btn-preview-deselect-all'),
    syllabusPreviewList: getById<HTMLElement>(root, 'syllabus-preview-list'),
    syllabusConfirmError: getById<HTMLElement>(root, 'syllabus-confirm-error'),
    btnImportBackHours: getById<HTMLButtonElement>(root, 'btn-import-back-hours'),
    btnConfirmSyllabusImport: getById<HTMLButtonElement>(root, 'btn-confirm-syllabus-import'),

    setupHoursDisplay: getById<HTMLElement>(root, 'setup-hours-display'),
    btnChangeHours: getById<HTMLButtonElement>(root, 'btn-change-hours'),
    btnOpenCycleConfig: getById<HTMLButtonElement>(root, 'btn-open-cycle-config'),
    subjectForm: getById<HTMLFormElement>(root, 'subject-form'),
    subjectNameInput: getById<HTMLInputElement>(root, 'subject-name-input'),
    addDifficultyButtons: root.querySelectorAll<HTMLButtonElement>(
      '#add-difficulty-control [data-difficulty]',
    ),
    addWeightButtons: root.querySelectorAll<HTMLButtonElement>('#add-weight-control [data-weight]'),
    addColorControl: getById<HTMLElement>(root, 'add-color-control'),
    subjectError: getById<HTMLElement>(root, 'subject-error'),
    setupSubjectCount: getById<HTMLElement>(root, 'setup-subject-count'),
    setupTotalPreview: getById<HTMLElement>(root, 'setup-total-preview'),
    setupSubjectsEmpty: getById<HTMLElement>(root, 'setup-subjects-empty'),
    setupSubjectsList: getById<HTMLOListElement>(root, 'setup-subjects-list'),
    btnBackToHours: getById<HTMLButtonElement>(root, 'btn-back-to-hours'),
    btnGoDashboard: getById<HTMLButtonElement>(root, 'btn-go-dashboard'),

    btnDashboardEditHours: getById<HTMLButtonElement>(root, 'btn-dashboard-edit-hours'),
    kpiWeeklyGoal: getById<HTMLElement>(root, 'kpi-weekly-goal'),
    kpiGoalMeta: getById<HTMLElement>(root, 'kpi-goal-meta'),
    kpiStudiedPercent: getById<HTMLElement>(root, 'kpi-studied-percent'),
    kpiStudiedTime: getById<HTMLElement>(root, 'kpi-studied-time'),
    kpiStudiedBar: getById<HTMLElement>(root, 'kpi-studied-bar'),
    kpiSubjectCount: getById<HTMLElement>(root, 'kpi-subject-count'),
    kpiPomodoroTotal: getById<HTMLElement>(root, 'kpi-pomodoro-total'),
    kpiStreakCard: getById<HTMLElement>(root, 'kpi-streak-card'),
    kpiStreakBadge: getById<HTMLElement>(root, 'kpi-streak-badge'),
    kpiStreakValue: getById<HTMLElement>(root, 'kpi-streak-value'),
    kpiStreakMeta: getById<HTMLElement>(root, 'kpi-streak-meta'),
    distributionBar: getById<HTMLElement>(root, 'distribution-bar'),
    distributionLegend: getById<HTMLElement>(root, 'distribution-legend'),
    btnDashboardCycleConfig: getById<HTMLButtonElement>(root, 'btn-dashboard-cycle-config'),
    nextSubjectCallout: getById<HTMLElement>(root, 'next-subject-callout'),
    nextSubjectDot: getById<HTMLElement>(root, 'next-subject-dot'),
    nextSubjectName: getById<HTMLElement>(root, 'next-subject-name'),
    nextSubjectMeta: getById<HTMLElement>(root, 'next-subject-meta'),
    btnNextSubjectStudy: getById<HTMLButtonElement>(root, 'btn-next-subject-study'),
    cycleCompleteBanner: getById<HTMLElement>(root, 'cycle-complete-banner'),
    btnBannerReplan: getById<HTMLButtonElement>(root, 'btn-banner-replan'),
    btnBannerResetWeek: getById<HTMLButtonElement>(root, 'btn-banner-reset-week'),
    dashboardSubjectsList: getById<HTMLElement>(root, 'dashboard-subjects-list'),
    btnEditCycle: getById<HTMLButtonElement>(root, 'btn-edit-cycle'),
    btnResetWeek: getById<HTMLButtonElement>(root, 'btn-reset-week'),

    evoProfileFilter: getById<HTMLSelectElement>(root, 'evo-profile-filter'),
    evoKpiToday: getById<HTMLElement>(root, 'evo-kpi-today'),
    evoKpiTodayMeta: getById<HTMLElement>(root, 'evo-kpi-today-meta'),
    evoKpiWeek: getById<HTMLElement>(root, 'evo-kpi-week'),
    evoKpiWeekPercent: getById<HTMLElement>(root, 'evo-kpi-week-percent'),
    evoKpiWeekBar: getById<HTMLElement>(root, 'evo-kpi-week-bar'),
    evoKpiMonth: getById<HTMLElement>(root, 'evo-kpi-month'),
    evoKpiMonthMeta: getById<HTMLElement>(root, 'evo-kpi-month-meta'),
    evoKpiStreakCard: getById<HTMLElement>(root, 'evo-kpi-streak-card'),
    evoKpiStreakBadge: getById<HTMLElement>(root, 'evo-kpi-streak-badge'),
    evoKpiStreakValue: getById<HTMLElement>(root, 'evo-kpi-streak-value'),
    evoKpiStreakMeta: getById<HTMLElement>(root, 'evo-kpi-streak-meta'),
    btnEvoPrevMonth: getById<HTMLButtonElement>(root, 'btn-evo-prev-month'),
    evoCalendarMonthLabel: getById<HTMLElement>(root, 'evo-calendar-month-label'),
    btnEvoNextMonth: getById<HTMLButtonElement>(root, 'btn-evo-next-month'),
    btnEvoToday: getById<HTMLButtonElement>(root, 'btn-evo-today'),
    evoRestWeekdayButtons: root.querySelectorAll<HTMLButtonElement>(
      '#evo-rest-weekdays [data-rest-weekday]',
    ),
    evoCalendarGrid: getById<HTMLElement>(root, 'evo-calendar-grid'),
    evoSelectedDayTitle: getById<HTMLElement>(root, 'evo-selected-day-title'),
    evoSelectedDayTotal: getById<HTMLElement>(root, 'evo-selected-day-total'),
    evoDayRestBar: getById<HTMLElement>(root, 'evo-day-rest-bar'),
    evoSelectedDayRestBadge: getById<HTMLElement>(root, 'evo-selected-day-rest-badge'),
    evoSelectedDayRestHint: getById<HTMLElement>(root, 'evo-selected-day-rest-hint'),
    btnEvoPinRestDay: getById<HTMLButtonElement>(root, 'btn-evo-pin-rest-day'),
    btnEvoToggleRestDay: getById<HTMLButtonElement>(root, 'btn-evo-toggle-rest-day'),
    evoSelectedDayContent: getById<HTMLElement>(root, 'evo-selected-day-content'),
    btnEvoDetailPrev: getById<HTMLButtonElement>(root, 'btn-evo-detail-prev'),
    btnEvoDetailNext: getById<HTMLButtonElement>(root, 'btn-evo-detail-next'),
    evoDayChartButtons: root.querySelectorAll<HTMLButtonElement>('[data-day-chart-mode]'),
    evoPeriodSubtitle: getById<HTMLElement>(root, 'evo-period-subtitle'),
    evoPeriodTotal: getById<HTMLElement>(root, 'evo-period-total'),
    evoScopeButtons: root.querySelectorAll<HTMLButtonElement>('[data-evo-scope]'),
    evoPeriodChartButtons: root.querySelectorAll<HTMLButtonElement>('[data-period-chart-mode]'),
    evoSubjectTotals: getById<HTMLElement>(root, 'evo-subject-totals'),
    evoRecentSessions: getById<HTMLElement>(root, 'evo-recent-sessions'),
    btnEvoBackDashboard: getById<HTMLButtonElement>(root, 'btn-evo-back-dashboard'),
    btnWipeAllData: getById<HTMLButtonElement>(root, 'btn-wipe-all-data'),

    pomoModal: getById<HTMLElement>(root, 'pomodoro-modal'),
    pomoDialog: queryRequired<HTMLElement>(root, '.pomo-dialog'),
    pomoSubjectDot: getById<HTMLElement>(root, 'pomo-subject-dot'),
    pomoSubjectName: getById<HTMLElement>(root, 'pomo-subject-name'),
    pomoSubjectDifficulty: getById<HTMLElement>(root, 'pomo-subject-difficulty'),
    pomoSubjectWeight: getById<HTMLElement>(root, 'pomo-subject-weight'),
    pomoSubjectProgress: getById<HTMLElement>(root, 'pomo-subject-progress'),
    btnPomoSound: getById<HTMLButtonElement>(root, 'btn-pomo-sound'),
    iconSoundOn: getById<SVGElement>(root, 'icon-sound-on'),
    iconSoundOff: getById<SVGElement>(root, 'icon-sound-off'),
    btnPomoSettings: getById<HTMLButtonElement>(root, 'btn-pomo-settings'),
    pomoSettingsPanel: getById<HTMLElement>(root, 'pomo-settings-panel'),
    pomoPresetButtons: root.querySelectorAll<HTMLButtonElement>('[data-pomo-preset]'),
    cfgFocusMin: getById<HTMLInputElement>(root, 'cfg-focus-min'),
    cfgShortMin: getById<HTMLInputElement>(root, 'cfg-short-min'),
    cfgLongMin: getById<HTMLInputElement>(root, 'cfg-long-min'),
    cfgPomoNotifications: getById<HTMLInputElement>(root, 'cfg-pomo-notifications'),
    pomoNotificationsStatus: getById<HTMLElement>(root, 'pomo-notifications-status'),
    btnTestPomoSound: getById<HTMLButtonElement>(root, 'btn-test-pomo-sound'),
    btnSavePomoConfig: getById<HTMLButtonElement>(root, 'btn-save-pomo-config'),
    btnPomoClose: getById<HTMLButtonElement>(root, 'btn-pomo-close'),

    pomoUnsavedBar: getById<HTMLElement>(root, 'pomo-unsaved-bar'),
    pomoUnsavedText: getById<HTMLElement>(root, 'pomo-unsaved-text'),
    btnUnsavedSave: getById<HTMLButtonElement>(root, 'btn-unsaved-save'),
    btnUnsavedDiscard: getById<HTMLButtonElement>(root, 'btn-unsaved-discard'),
    btnUnsavedContinue: getById<HTMLButtonElement>(root, 'btn-unsaved-continue'),

    pomoTabs: root.querySelectorAll<HTMLButtonElement>('[data-pomo-mode]'),
    pomoRingProgress: getById<SVGCircleElement>(root, 'pomo-ring-progress'),
    pomoOvertimeBadge: getById<HTMLElement>(root, 'pomo-overtime-badge'),
    pomoClock: getById<HTMLElement>(root, 'pomo-clock'),
    pomoStatus: getById<HTMLElement>(root, 'pomo-status'),
    pomoSessionCount: getById<HTMLElement>(root, 'pomo-session-count'),

    pomoCompleteBanner: getById<HTMLElement>(root, 'pomo-complete-banner'),
    pomoCompleteText: getById<HTMLElement>(root, 'pomo-complete-text'),
    btnPomoNextAction: getById<HTMLButtonElement>(root, 'btn-pomo-next-action'),

    btnPomoReset: getById<HTMLButtonElement>(root, 'btn-pomo-reset'),
    btnPomoToggle: getById<HTMLButtonElement>(root, 'btn-pomo-toggle'),
    btnPomoSaveExit: getById<HTMLButtonElement>(root, 'btn-pomo-save-exit'),
    pomoChecklistContainer: getById<HTMLElement>(root, 'pomo-checklist-container'),

    cycleConfigModal: getById<HTMLElement>(root, 'cycle-config-modal'),
    cycleConfigForm: getById<HTMLFormElement>(root, 'cycle-config-form'),
    btnCloseCycleConfig: getById<HTMLButtonElement>(root, 'btn-close-cycle-config'),
    cfgDiffEasy: getById<HTMLInputElement>(root, 'cfg-diff-easy'),
    cfgDiffMedium: getById<HTMLInputElement>(root, 'cfg-diff-medium'),
    cfgDiffHard: getById<HTMLInputElement>(root, 'cfg-diff-hard'),
    cfgWeight1: getById<HTMLInputElement>(root, 'cfg-weight-1'),
    cfgWeight2: getById<HTMLInputElement>(root, 'cfg-weight-2'),
    cfgWeight3: getById<HTMLInputElement>(root, 'cfg-weight-3'),
    cfgWeight4: getById<HTMLInputElement>(root, 'cfg-weight-4'),
    cfgWeight5: getById<HTMLInputElement>(root, 'cfg-weight-5'),
    cycleConfigError: getById<HTMLElement>(root, 'cycle-config-error'),
    cycleConfigStatus: getById<HTMLElement>(root, 'cycle-config-status'),
    btnResetCycleConfig: getById<HTMLButtonElement>(root, 'btn-reset-cycle-config'),
    btnCancelCycleConfig: getById<HTMLButtonElement>(root, 'btn-cancel-cycle-config'),
    btnApplyCycleConfig: getById<HTMLButtonElement>(root, 'btn-apply-cycle-config'),

    restWeekdayModal: getById<HTMLElement>(root, 'rest-weekday-modal'),
    restWeekdayModalTitle: getById<HTMLElement>(root, 'rest-weekday-modal-title'),
    restWeekdayModalDesc: getById<HTMLElement>(root, 'rest-weekday-modal-desc'),
    btnCloseRestWeekday: getById<HTMLButtonElement>(root, 'btn-close-rest-weekday'),
    restWeekdayWarningTitle: getById<HTMLElement>(root, 'rest-weekday-warning-title'),
    restWeekdayImpact: getById<HTMLElement>(root, 'rest-weekday-impact'),
    restWeekdayNote: getById<HTMLElement>(root, 'rest-weekday-note'),
    btnCancelRestWeekday: getById<HTMLButtonElement>(root, 'btn-cancel-rest-weekday'),
    btnRestWeekdayAll: getById<HTMLButtonElement>(root, 'btn-rest-weekday-all'),
    btnRestWeekdayFutureOnly: getById<HTMLButtonElement>(root, 'btn-rest-weekday-future-only'),

    resetWeekModal: getById<HTMLElement>(root, 'reset-week-modal'),
    btnCloseResetWeek: getById<HTMLButtonElement>(root, 'btn-close-reset-week'),
    btnCancelReset: getById<HTMLButtonElement>(root, 'btn-cancel-reset'),
    btnConfirmReset: getById<HTMLButtonElement>(root, 'btn-confirm-reset'),

    wipeDataModal: getById<HTMLElement>(root, 'wipe-data-modal'),
    btnCloseWipeData: getById<HTMLButtonElement>(root, 'btn-close-wipe-data'),
    btnCancelWipeData: getById<HTMLButtonElement>(root, 'btn-cancel-wipe-data'),
    btnConfirmWipeData: getById<HTMLButtonElement>(root, 'btn-confirm-wipe-data'),

    cycleCompleteModal: getById<HTMLElement>(root, 'cycle-complete-modal'),
    btnCloseCycleComplete: getById<HTMLButtonElement>(root, 'btn-close-cycle-complete'),
    cycleCompleteStudied: getById<HTMLElement>(root, 'cycle-complete-studied'),
    cycleCompleteSubjects: getById<HTMLElement>(root, 'cycle-complete-subjects'),
    cycleCompleteStreak: getById<HTMLElement>(root, 'cycle-complete-streak'),
    btnCycleCompleteLater: getById<HTMLButtonElement>(root, 'btn-cycle-complete-later'),
    btnCycleCompleteReplan: getById<HTMLButtonElement>(root, 'btn-cycle-complete-replan'),
    btnCycleCompleteReset: getById<HTMLButtonElement>(root, 'btn-cycle-complete-reset'),

    profileManagerModal: getById<HTMLElement>(root, 'profile-manager-modal'),
    btnCloseProfileManager: getById<HTMLButtonElement>(root, 'btn-close-profile-manager'),
    btnDoneProfileManager: getById<HTMLButtonElement>(root, 'btn-done-profile-manager'),
    createProfileForm: getById<HTMLFormElement>(root, 'create-profile-form'),
    newProfileNameInput: getById<HTMLInputElement>(root, 'new-profile-name-input'),
    btnCreateProfile: getById<HTMLButtonElement>(root, 'btn-create-profile'),
    profileManagerError: getById<HTMLElement>(root, 'profile-manager-error'),
    profileManagerStatus: getById<HTMLElement>(root, 'profile-manager-status'),
    profileManagerList: getById<HTMLElement>(root, 'profile-manager-list'),

    backupModal: getById<HTMLElement>(root, 'backup-modal'),
    btnCloseBackup: getById<HTMLButtonElement>(root, 'btn-close-backup'),
    btnDoneBackup: getById<HTMLButtonElement>(root, 'btn-done-backup'),
    btnExportBackup: getById<HTMLButtonElement>(root, 'btn-export-backup'),
    btnImportBackup: getById<HTMLButtonElement>(root, 'btn-import-backup'),
    backupFileInput: getById<HTMLInputElement>(root, 'backup-file-input'),
    backupError: getById<HTMLElement>(root, 'backup-error'),
    backupStatus: getById<HTMLElement>(root, 'backup-status'),
    backupMergePreview: getById<HTMLElement>(root, 'backup-merge-preview'),
    backupPreviewMeta: getById<HTMLElement>(root, 'backup-preview-meta'),
    backupPreviewList: getById<HTMLElement>(root, 'backup-preview-list'),
    btnCancelBackupMerge: getById<HTMLButtonElement>(root, 'btn-cancel-backup-merge'),
    btnConfirmBackupMerge: getById<HTMLButtonElement>(root, 'btn-confirm-backup-merge'),
  };
}

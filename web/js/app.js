(function (global) {
  'use strict';

  var Cycle = global.StudyCycle.Cycle;
  var Storage = global.StudyCycle.Storage;
  var Pomodoro = global.StudyCycle.Pomodoro;

  var RING_RADIUS = 104;
  var RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
  var BASE_TITLE = 'Ciclo de Estudos';

  var state = Storage.loadState();
  var selectedAddDifficulty = 'medium';
  var selectedAddWeight = Cycle.DEFAULT_WEIGHT;
  var activeSubjectId = null;
  var pomodoro = null;
  var suggestedNextMode = 'shortBreak';
  var lastFocusedElement = null;

  var el = {
    stepper: document.getElementById('stepper'),
    stepNavButtons: document.querySelectorAll('[data-step-nav]'),
    headerActions: document.getElementById('header-actions'),
    btnHeaderEdit: document.getElementById('btn-header-edit'),
    btnHeaderReset: document.getElementById('btn-header-reset'),
    btnThemeToggle: document.getElementById('btn-theme-toggle'),
    iconThemeMoon: document.getElementById('icon-theme-moon'),
    iconThemeSun: document.getElementById('icon-theme-sun'),
    themeToggleLabel: document.getElementById('theme-toggle-label'),

    sections: {
      hours: document.getElementById('step-hours'),
      subjects: document.getElementById('step-subjects'),
      dashboard: document.getElementById('step-dashboard')
    },

    // Step 1
    hoursForm: document.getElementById('hours-form'),
    weeklyHoursInput: document.getElementById('weekly-hours-input'),
    hoursError: document.getElementById('hours-error'),
    presetChips: document.querySelectorAll('[data-hours-preset]'),

    // Step 2
    setupHoursDisplay: document.getElementById('setup-hours-display'),
    btnChangeHours: document.getElementById('btn-change-hours'),
    subjectForm: document.getElementById('subject-form'),
    subjectNameInput: document.getElementById('subject-name-input'),
    addDifficultyButtons: document.querySelectorAll('#add-difficulty-control [data-difficulty]'),
    addWeightButtons: document.querySelectorAll('#add-weight-control [data-weight]'),
    subjectError: document.getElementById('subject-error'),
    setupSubjectCount: document.getElementById('setup-subject-count'),
    setupTotalPreview: document.getElementById('setup-total-preview'),
    setupSubjectsEmpty: document.getElementById('setup-subjects-empty'),
    setupSubjectsList: document.getElementById('setup-subjects-list'),
    btnBackToHours: document.getElementById('btn-back-to-hours'),
    btnGoDashboard: document.getElementById('btn-go-dashboard'),

    // Step 3
    resetConfirmBar: document.getElementById('reset-confirm-bar'),
    btnConfirmReset: document.getElementById('btn-confirm-reset'),
    btnCancelReset: document.getElementById('btn-cancel-reset'),
    btnDashboardEditHours: document.getElementById('btn-dashboard-edit-hours'),
    kpiWeeklyGoal: document.getElementById('kpi-weekly-goal'),
    kpiGoalMeta: document.getElementById('kpi-goal-meta'),
    kpiStudiedPercent: document.getElementById('kpi-studied-percent'),
    kpiStudiedTime: document.getElementById('kpi-studied-time'),
    kpiStudiedBar: document.getElementById('kpi-studied-bar'),
    kpiSubjectCount: document.getElementById('kpi-subject-count'),
    kpiPomodoroTotal: document.getElementById('kpi-pomodoro-total'),
    distributionBar: document.getElementById('distribution-bar'),
    distributionLegend: document.getElementById('distribution-legend'),
    dashboardSubjectsList: document.getElementById('dashboard-subjects-list'),
    btnEditCycle: document.getElementById('btn-edit-cycle'),
    btnResetWeek: document.getElementById('btn-reset-week'),

    // Pomodoro Modal
    pomoModal: document.getElementById('pomodoro-modal'),
    pomoDialog: document.querySelector('.pomo-dialog'),
    pomoSubjectDot: document.getElementById('pomo-subject-dot'),
    pomoSubjectName: document.getElementById('pomo-subject-name'),
    pomoSubjectDifficulty: document.getElementById('pomo-subject-difficulty'),
    pomoSubjectWeight: document.getElementById('pomo-subject-weight'),
    pomoSubjectProgress: document.getElementById('pomo-subject-progress'),
    btnPomoSound: document.getElementById('btn-pomo-sound'),
    iconSoundOn: document.getElementById('icon-sound-on'),
    iconSoundOff: document.getElementById('icon-sound-off'),
    btnPomoSettings: document.getElementById('btn-pomo-settings'),
    pomoSettingsPanel: document.getElementById('pomo-settings-panel'),
    pomoPresetButtons: document.querySelectorAll('[data-pomo-preset]'),
    cfgFocusMin: document.getElementById('cfg-focus-min'),
    cfgShortMin: document.getElementById('cfg-short-min'),
    cfgLongMin: document.getElementById('cfg-long-min'),
    btnTestPomoSound: document.getElementById('btn-test-pomo-sound'),
    btnSavePomoConfig: document.getElementById('btn-save-pomo-config'),
    btnPomoClose: document.getElementById('btn-pomo-close'),

    pomoUnsavedBar: document.getElementById('pomo-unsaved-bar'),
    pomoUnsavedText: document.getElementById('pomo-unsaved-text'),
    btnUnsavedSave: document.getElementById('btn-unsaved-save'),
    btnUnsavedDiscard: document.getElementById('btn-unsaved-discard'),
    btnUnsavedContinue: document.getElementById('btn-unsaved-continue'),

    pomoTabs: document.querySelectorAll('[data-pomo-mode]'),
    pomoRingProgress: document.getElementById('pomo-ring-progress'),
    pomoClock: document.getElementById('pomo-clock'),
    pomoStatus: document.getElementById('pomo-status'),
    pomoSessionCount: document.getElementById('pomo-session-count'),

    pomoCompleteBanner: document.getElementById('pomo-complete-banner'),
    pomoCompleteText: document.getElementById('pomo-complete-text'),
    btnPomoNextAction: document.getElementById('btn-pomo-next-action'),

    btnPomoReset: document.getElementById('btn-pomo-reset'),
    btnPomoToggle: document.getElementById('btn-pomo-toggle'),
    btnPomoSaveExit: document.getElementById('btn-pomo-save-exit')
  };

  function persist() {
    Storage.saveState(state);
  }

  function getResolvedTheme() {
    if (state.theme === 'dark' || state.theme === 'light') {
      return state.theme;
    }
    return global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function applyTheme() {
    var resolved = getResolvedTheme();
    var isDark = resolved === 'dark';
    document.documentElement.setAttribute('data-theme', resolved);
    if (el.btnThemeToggle) {
      el.iconThemeMoon.classList.toggle('hidden', isDark);
      el.iconThemeSun.classList.toggle('hidden', !isDark);
      el.themeToggleLabel.textContent = isDark ? 'Claro' : 'Escuro';
      var actionText = isDark ? 'Ativar tema claro' : 'Ativar tema escuro';
      el.btnThemeToggle.setAttribute('aria-label', actionText);
      el.btnThemeToggle.setAttribute('title', actionText);
      el.btnThemeToggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    }
  }

  function toggleTheme() {
    state.theme = getResolvedTheme() === 'dark' ? 'light' : 'dark';
    persist();
    applyTheme();
  }

  function createId() {
    return 'subj-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function pickNextColor() {
    var used = {};
    state.subjects.forEach(function (s) {
      used[s.color] = true;
    });
    for (var i = 0; i < Cycle.SUBJECT_COLORS.length; i++) {
      var candidate = Cycle.SUBJECT_COLORS[i];
      if (!used[candidate]) {
        return candidate;
      }
    }
    return Cycle.getNextColor(state.subjects.length);
  }

  function findSubject(subjectId) {
    for (var i = 0; i < state.subjects.length; i++) {
      if (state.subjects[i].id === subjectId) {
        return state.subjects[i];
      }
    }
    return null;
  }

  function findCalculatedItem(subjectId) {
    var calc = Cycle.calculateCycle(state.weeklyHours, state.subjects, state.pomodoroConfig.focusMin);
    for (var i = 0; i < calc.items.length; i++) {
      if (calc.items[i].id === subjectId) {
        return calc.items[i];
      }
    }
    return null;
  }

  function parseWeeklyHoursInput(rawValue) {
    var normalized = String(rawValue || '').trim().replace(',', '.');
    var value = Number(normalized);
    if (!Number.isFinite(value) || value < 0.5) {
      return { valid: false, message: 'Informe um valor entre 0,5 e 168 horas semanais.' };
    }
    if (value > 168) {
      return { valid: false, message: 'Uma semana tem no máximo 168 horas.' };
    }
    return { valid: true, value: Math.round(value * 2) / 2 === value ? value : Math.round(value * 100) / 100 };
  }

  function showHoursError(msg) {
    if (!msg) {
      el.hoursError.textContent = '';
      el.hoursError.classList.add('hidden');
      return;
    }
    el.hoursError.textContent = msg;
    el.hoursError.classList.remove('hidden');
  }

  function showSubjectError(msg) {
    if (!msg) {
      el.subjectError.textContent = '';
      el.subjectError.classList.add('hidden');
      return;
    }
    el.subjectError.textContent = msg;
    el.subjectError.classList.remove('hidden');
  }

  function syncPresetChips(currentValue) {
    el.presetChips.forEach(function (chip) {
      var preset = Number(chip.getAttribute('data-hours-preset'));
      chip.classList.toggle('active', preset === Number(currentValue));
    });
  }

  function setStep(stepName) {
    if (stepName === 'dashboard' && state.subjects.length === 0) {
      stepName = 'subjects';
    }
    state.step = stepName;
    el.resetConfirmBar.classList.add('hidden');
    persist();
    render();
  }

  function renderHeader() {
    var isDashboard = state.step === 'dashboard';
    el.stepper.classList.toggle('hidden', isDashboard);
    el.headerActions.classList.toggle('hidden', !isDashboard);

    el.stepNavButtons.forEach(function (btn) {
      var target = btn.getAttribute('data-step-nav');
      btn.classList.remove('active', 'done');
      btn.disabled = target === 'dashboard' && state.subjects.length === 0;

      if (target === state.step) {
        btn.classList.add('active');
      } else if (
        (target === 'hours' && (state.step === 'subjects' || state.step === 'dashboard')) ||
        (target === 'subjects' && state.step === 'dashboard')
      ) {
        btn.classList.add('done');
      }
    });
  }

  function renderHoursStep() {
    el.weeklyHoursInput.value = String(state.weeklyHours);
    syncPresetChips(state.weeklyHours);
  }

  function renderSubjectsStep() {
    var calc = Cycle.calculateCycle(state.weeklyHours, state.subjects, state.pomodoroConfig.focusMin);
    el.setupHoursDisplay.textContent = Cycle.formatMinutes(calc.totalMinutes);
    el.setupSubjectCount.textContent = String(state.subjects.length);

    if (state.subjects.length > 0) {
      el.setupTotalPreview.textContent = 'Total distribuído: ' + Cycle.formatMinutes(calc.totalMinutes);
    } else {
      el.setupTotalPreview.textContent = '';
    }

    el.setupSubjectsEmpty.classList.toggle('hidden', state.subjects.length > 0);
    el.btnGoDashboard.disabled = state.subjects.length === 0;

    el.setupSubjectsList.textContent = '';
    calc.items.forEach(function (item) {
      var li = document.createElement('li');
      li.className = 'setup-subject-row';

      var main = document.createElement('div');
      main.className = 'setup-subject-main';

      var dot = document.createElement('span');
      dot.className = 'subject-dot';
      dot.style.backgroundColor = item.color;

      var nameEl = document.createElement('span');
      nameEl.className = 'setup-subject-name';
      nameEl.textContent = item.name;
      nameEl.title = item.name;

      main.appendChild(dot);
      main.appendChild(nameEl);

      // Inline difficulty and weight switchers
      var controlsWrap = document.createElement('div');
      controlsWrap.className = 'setup-subject-controls';

      var diffGroup = document.createElement('div');
      diffGroup.className = 'inline-diff-group';
      diffGroup.setAttribute('role', 'group');
      diffGroup.setAttribute('aria-label', 'Dificuldade de ' + item.name);

      Cycle.DIFFICULTY_ORDER.forEach(function (diffKey) {
        var diffInfo = Cycle.DIFFICULTIES[diffKey];
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'inline-diff-btn' + (item.difficulty === diffKey ? ' active' : '');
        btn.setAttribute('data-difficulty', diffKey);
        btn.setAttribute('aria-pressed', item.difficulty === diffKey ? 'true' : 'false');
        btn.textContent = diffInfo.label;
        btn.addEventListener('click', function () {
          updateSubjectDifficulty(item.id, diffKey);
        });
        diffGroup.appendChild(btn);
      });

      var weightGroup = document.createElement('div');
      weightGroup.className = 'inline-weight-group';
      weightGroup.setAttribute('role', 'group');
      weightGroup.setAttribute('aria-label', 'Peso de ' + item.name);

      var weightLabel = document.createElement('span');
      weightLabel.className = 'inline-weight-label';
      weightLabel.textContent = 'Peso';
      weightGroup.appendChild(weightLabel);

      Cycle.WEIGHT_OPTIONS.forEach(function (weightVal) {
        var wBtn = document.createElement('button');
        wBtn.type = 'button';
        wBtn.className = 'inline-weight-btn' + (item.weight === weightVal ? ' active' : '');
        wBtn.setAttribute('data-weight', String(weightVal));
        wBtn.setAttribute('aria-pressed', item.weight === weightVal ? 'true' : 'false');
        wBtn.textContent = String(weightVal);
        wBtn.addEventListener('click', function () {
          updateSubjectWeight(item.id, weightVal);
        });
        weightGroup.appendChild(wBtn);
      });

      controlsWrap.appendChild(diffGroup);
      controlsWrap.appendChild(weightGroup);

      var preview = document.createElement('div');
      preview.className = 'setup-subject-preview';
      var previewStrong = document.createElement('strong');
      previewStrong.textContent = Cycle.formatMinutes(item.allocatedMinutes);
      var previewPct = document.createElement('span');
      previewPct.textContent = Math.round(item.percentage) + '% do ciclo';
      preview.appendChild(previewStrong);
      preview.appendChild(previewPct);

      var removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'icon-btn danger';
      removeBtn.setAttribute('aria-label', 'Remover ' + item.name);
      removeBtn.title = 'Remover matéria';
      removeBtn.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<polyline points="3 6 5 6 21 6"></polyline>' +
        '<path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>' +
        '<path d="M10 11v6"></path><path d="M14 11v6"></path>' +
        '<path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>' +
        '</svg>';
      removeBtn.addEventListener('click', function () {
        removeSubject(item.id);
      });

      li.appendChild(main);
      li.appendChild(controlsWrap);
      li.appendChild(preview);
      li.appendChild(removeBtn);
      el.setupSubjectsList.appendChild(li);
    });
  }

  function renderDashboardStep() {
    var calc = Cycle.calculateCycle(state.weeklyHours, state.subjects, state.pomodoroConfig.focusMin);
    var totalGoalSeconds = calc.totalMinutes * 60;
    var totalStudiedSeconds = 0;
    var totalPomodoros = 0;

    calc.items.forEach(function (item) {
      totalStudiedSeconds += item.studiedSeconds;
      totalPomodoros += item.completedPomodoros;
    });

    var overallPct = totalGoalSeconds > 0
      ? Math.min(100, (totalStudiedSeconds / totalGoalSeconds) * 100)
      : 0;
    var displayPct = totalStudiedSeconds > 0 && overallPct < 1
      ? '<1%'
      : Math.round(overallPct) + '%';

    el.kpiWeeklyGoal.textContent = Cycle.formatMinutes(calc.totalMinutes);
    var estTotalPomos = calc.totalMinutes > 0
      ? Math.max(1, Math.round(calc.totalMinutes / state.pomodoroConfig.focusMin))
      : 0;
    el.kpiGoalMeta.textContent = 'Aprox. ' + estTotalPomos + ' pomodoros de ' + state.pomodoroConfig.focusMin + 'min';

    el.kpiStudiedTime.textContent = Cycle.formatDurationSeconds(totalStudiedSeconds);
    el.kpiStudiedPercent.textContent = displayPct;
    el.kpiStudiedBar.style.width = overallPct.toFixed(1) + '%';

    el.kpiSubjectCount.textContent = String(calc.items.length);
    el.kpiPomodoroTotal.textContent = totalPomodoros === 1
      ? '1 pomodoro concluído'
      : totalPomodoros + ' pomodoros concluídos';

    // Distribution bar & legend
    el.distributionBar.textContent = '';
    el.distributionLegend.textContent = '';

    calc.items.forEach(function (item) {
      var seg = document.createElement('div');
      seg.className = 'distribution-segment';
      seg.style.width = item.percentage.toFixed(2) + '%';
      seg.style.backgroundColor = item.color;
      seg.title =
        item.name +
        ' (' + item.difficultyLabel + ', Peso ' + item.weight + ') — ' +
        Cycle.formatMinutes(item.allocatedMinutes) +
        ' (' + Math.round(item.percentage) + '%)';
      el.distributionBar.appendChild(seg);

      var leg = document.createElement('div');
      leg.className = 'legend-item';
      var dot = document.createElement('span');
      dot.className = 'subject-dot';
      dot.style.backgroundColor = item.color;
      var text = document.createElement('span');
      text.textContent = item.name + ' (' + Math.round(item.percentage) + '%)';
      leg.appendChild(dot);
      leg.appendChild(text);
      el.distributionLegend.appendChild(leg);
    });

    // Subject cards
    el.dashboardSubjectsList.textContent = '';
    calc.items.forEach(function (item) {
      var card = document.createElement('article');
      card.className = 'subject-card';

      var accent = document.createElement('div');
      accent.className = 'subject-card-accent';
      accent.style.backgroundColor = item.color;

      var top = document.createElement('div');
      top.className = 'subject-card-top';

      var titleWrap = document.createElement('div');
      titleWrap.className = 'subject-card-title-wrap';

      var h3 = document.createElement('h3');
      h3.className = 'subject-card-name';
      h3.textContent = item.name;

      var badgesWrap = document.createElement('div');
      badgesWrap.className = 'subject-badges';

      var badge = document.createElement('span');
      badge.className = 'difficulty-badge ' + item.difficulty;
      badge.textContent = item.difficultyLabel;

      var weightBadge = document.createElement('span');
      weightBadge.className = 'weight-badge';
      weightBadge.textContent = 'Peso ' + item.weight;

      badgesWrap.appendChild(badge);
      badgesWrap.appendChild(weightBadge);

      titleWrap.appendChild(h3);
      titleWrap.appendChild(badgesWrap);

      var alloc = document.createElement('div');
      alloc.className = 'subject-card-allocation';

      var hoursEl = document.createElement('span');
      hoursEl.className = 'subject-card-hours';
      hoursEl.textContent = Cycle.formatMinutes(item.allocatedMinutes);

      var subEl = document.createElement('span');
      subEl.className = 'subject-card-sub';
      subEl.textContent = Math.round(item.percentage) + '% • ~' + item.estimatedPomodoros + ' pomodoros';

      alloc.appendChild(hoursEl);
      alloc.appendChild(subEl);

      top.appendChild(titleWrap);
      top.appendChild(alloc);

      var progressWrap = document.createElement('div');
      var progressMeta = document.createElement('div');
      progressMeta.className = 'subject-progress-meta';

      var studiedLabel = document.createElement('span');
      studiedLabel.textContent = 'Estudado: ' + Cycle.formatDurationSeconds(item.studiedSeconds) + ' / ' + Cycle.formatMinutes(item.allocatedMinutes);

      var remLabel = document.createElement('span');
      if (item.remainingSeconds === 0 && item.allocatedSeconds > 0) {
        remLabel.textContent = 'Meta concluída!';
      } else {
        remLabel.textContent = 'Faltam ' + Cycle.formatDurationSeconds(item.remainingSeconds);
      }

      progressMeta.appendChild(studiedLabel);
      progressMeta.appendChild(remLabel);

      var track = document.createElement('div');
      track.className = 'progress-track';
      var fill = document.createElement('div');
      fill.className = 'progress-fill';
      fill.style.width = item.progressPercent.toFixed(1) + '%';
      fill.style.backgroundColor = item.color;
      track.appendChild(fill);

      progressWrap.appendChild(progressMeta);
      progressWrap.appendChild(track);

      var footer = document.createElement('div');
      footer.className = 'subject-card-footer';

      var pomoInfo = document.createElement('span');
      pomoInfo.className = 'subject-pomo-info';
      pomoInfo.textContent = item.completedPomodoros === 1
        ? '1 pomodoro concluído'
        : item.completedPomodoros + ' pomodoros concluídos';

      var studyBtn = document.createElement('button');
      studyBtn.type = 'button';
      studyBtn.className = 'btn btn-study';
      studyBtn.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">' +
        '<polygon points="6 4 20 12 6 20 6 4"></polygon>' +
        '</svg>' +
        '<span>Estudar</span>';
      studyBtn.addEventListener('click', function () {
        openPomodoro(item.id);
      });

      footer.appendChild(pomoInfo);
      footer.appendChild(studyBtn);

      card.appendChild(accent);
      card.appendChild(top);
      card.appendChild(progressWrap);
      card.appendChild(footer);
      el.dashboardSubjectsList.appendChild(card);
    });
  }

  function render() {
    renderHeader();
    Object.keys(el.sections).forEach(function (key) {
      el.sections[key].classList.toggle('hidden', state.step !== key);
    });

    if (state.step === 'hours') {
      renderHoursStep();
    } else if (state.step === 'subjects') {
      renderSubjectsStep();
    } else {
      renderDashboardStep();
    }
  }

  // Subject mutations
  function addSubject(name, difficulty, weight) {
    var trimmed = String(name || '').trim();
    if (!trimmed) {
      showSubjectError('Digite o nome da matéria antes de adicionar.');
      el.subjectNameInput.focus();
      return;
    }

    var duplicate = state.subjects.some(function (s) {
      return s.name.toLowerCase() === trimmed.toLowerCase();
    });
    if (duplicate) {
      showSubjectError('Essa matéria já está na sua lista.');
      el.subjectNameInput.focus();
      return;
    }

    showSubjectError('');
    state.subjects.push({
      id: createId(),
      name: trimmed.slice(0, 80),
      difficulty: Cycle.DIFFICULTIES[difficulty] ? difficulty : 'medium',
      weight: Cycle.sanitizeWeight(weight),
      studiedSeconds: 0,
      completedPomodoros: 0,
      color: pickNextColor()
    });
    persist();
    el.subjectNameInput.value = '';
    el.subjectNameInput.focus();
    renderSubjectsStep();
    renderHeader();
  }

  function updateSubjectDifficulty(subjectId, difficulty) {
    var subject = findSubject(subjectId);
    if (!subject || !Cycle.DIFFICULTIES[difficulty]) {
      return;
    }
    subject.difficulty = difficulty;
    persist();
    renderSubjectsStep();
  }

  function updateSubjectWeight(subjectId, weight) {
    var subject = findSubject(subjectId);
    if (!subject) {
      return;
    }
    subject.weight = Cycle.sanitizeWeight(weight);
    persist();
    renderSubjectsStep();
  }

  function removeSubject(subjectId) {
    state.subjects = state.subjects.filter(function (s) {
      return s.id !== subjectId;
    });
    persist();
    renderSubjectsStep();
    renderHeader();
  }

  function creditFocusToActiveSubject(seconds, completedPomodoro) {
    if (!activeSubjectId || seconds <= 0) {
      return;
    }
    var subject = findSubject(activeSubjectId);
    if (!subject) {
      return;
    }
    subject.studiedSeconds = Math.max(0, Math.floor(Number(subject.studiedSeconds) || 0)) + Math.floor(seconds);
    if (completedPomodoro) {
      subject.completedPomodoros = Math.max(0, Math.floor(Number(subject.completedPomodoros) || 0)) + 1;
    }
    persist();
    updatePomodoroSubjectProgress();
    if (state.step === 'dashboard') {
      renderDashboardStep();
    }
  }

  // Pomodoro Modal
  function ensurePomodoroInstance() {
    if (pomodoro) {
      return pomodoro;
    }
    pomodoro = Pomodoro.createPomodoro({
      config: state.pomodoroConfig,
      onTick: renderPomodoroState,
      onComplete: handlePomodoroComplete
    });
    return pomodoro;
  }

  function updatePomodoroSubjectProgress() {
    var item = findCalculatedItem(activeSubjectId);
    if (!item) {
      return;
    }
    el.pomoSubjectDot.style.backgroundColor = item.color;
    el.pomoSubjectName.textContent = item.name;
    el.pomoSubjectDifficulty.textContent = item.difficultyLabel;
    el.pomoSubjectDifficulty.className = 'difficulty-badge ' + item.difficulty;
    el.pomoSubjectWeight.textContent = 'Peso ' + item.weight;
    el.pomoSubjectProgress.textContent =
      'Estudado: ' + Cycle.formatDurationSeconds(item.studiedSeconds) + ' / ' + Cycle.formatMinutes(item.allocatedMinutes);
  }

  function syncSoundButtonUI() {
    var enabled = Boolean(state.pomodoroConfig.soundEnabled);
    el.iconSoundOn.classList.toggle('hidden', !enabled);
    el.iconSoundOff.classList.toggle('hidden', enabled);
    el.btnPomoSound.title = enabled ? 'Som ativado' : 'Som desativado';
    el.btnPomoSound.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  }

  function syncConfigInputs() {
    el.cfgFocusMin.value = String(state.pomodoroConfig.focusMin);
    el.cfgShortMin.value = String(state.pomodoroConfig.shortBreakMin);
    el.cfgLongMin.value = String(state.pomodoroConfig.longBreakMin);
  }

  function openPomodoro(subjectId) {
    var subject = findSubject(subjectId);
    if (!subject) {
      return;
    }
    lastFocusedElement = document.activeElement;
    activeSubjectId = subjectId;

    var timer = ensurePomodoroInstance();
    timer.configure(state.pomodoroConfig);
    timer.resetSession();

    el.pomoCompleteBanner.classList.add('hidden');
    el.pomoUnsavedBar.classList.add('hidden');
    el.pomoSettingsPanel.classList.add('hidden');
    el.btnPomoSettings.setAttribute('aria-expanded', 'false');

    updatePomodoroSubjectProgress();
    syncSoundButtonUI();
    syncConfigInputs();
    renderPomodoroState(timer.getState());

    el.pomoModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    el.btnPomoToggle.focus();
  }

  function finalizeClosePomodoro() {
    if (pomodoro) {
      pomodoro.destroy();
    }
    activeSubjectId = null;
    el.pomoModal.classList.add('hidden');
    el.pomoUnsavedBar.classList.add('hidden');
    el.pomoCompleteBanner.classList.add('hidden');
    document.body.style.overflow = '';
    document.title = BASE_TITLE;
    if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
      lastFocusedElement.focus();
    }
  }

  function requestClosePomodoro() {
    if (!pomodoro) {
      finalizeClosePomodoro();
      return;
    }
    pomodoro.pause();
    var snap = pomodoro.getState();
    if (snap.unsavedFocusSeconds > 0) {
      el.pomoUnsavedText.textContent =
        'Você tem ' + Cycle.formatClock(snap.unsavedFocusSeconds) + ' de foco não salvos.';
      el.pomoUnsavedBar.classList.remove('hidden');
      return;
    }
    finalizeClosePomodoro();
  }

  function handleSaveAndExit() {
    if (pomodoro) {
      pomodoro.pause();
      var secs = pomodoro.consumeUnsavedFocusSeconds();
      if (secs > 0) {
        creditFocusToActiveSubject(secs, false);
      }
    }
    finalizeClosePomodoro();
  }

  function handlePomodoroComplete(info) {
    var subject = findSubject(activeSubjectId);
    var subjectName = subject ? subject.name : 'matéria';

    if (info.mode === 'focus') {
      creditFocusToActiveSubject(info.creditedSeconds, true);
      suggestedNextMode = info.suggestedNextMode;
      var durationLabel = Cycle.formatDurationSeconds(info.creditedSeconds);
      el.pomoCompleteText.textContent =
        'Pomodoro concluído! +' + durationLabel + ' registrados em ' + subjectName + '.';
      el.btnPomoNextAction.textContent = info.suggestedNextMode === 'longBreak'
        ? 'Iniciar pausa longa'
        : 'Iniciar pausa curta';
    } else {
      suggestedNextMode = 'focus';
      el.pomoCompleteText.textContent = 'Pausa concluída! Hora de voltar ao foco.';
      el.btnPomoNextAction.textContent = 'Voltar ao foco';
    }

    el.pomoCompleteBanner.classList.remove('hidden');
  }

  function renderPomodoroState(snap) {
    el.pomoDialog.setAttribute('data-mode', snap.mode);

    el.pomoTabs.forEach(function (tab) {
      var mode = tab.getAttribute('data-pomo-mode');
      var isActive = mode === snap.mode;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    var formattedClock = Cycle.formatClock(snap.remainingSeconds);
    el.pomoClock.textContent = formattedClock;

    el.pomoRingProgress.style.strokeDasharray = String(RING_CIRCUMFERENCE);
    var offset = RING_CIRCUMFERENCE * (1 - snap.progressRatio);
    el.pomoRingProgress.style.strokeDashoffset = String(offset);

    if (snap.isRunning) {
      el.pomoStatus.textContent = snap.mode === 'focus'
        ? 'Focando...'
        : snap.mode === 'shortBreak'
          ? 'Em pausa curta'
          : 'Em pausa longa';
      el.btnPomoToggle.textContent = 'Pausar';
    } else if (snap.remainingSeconds === 0) {
      el.pomoStatus.textContent = 'Bloco concluído';
      el.btnPomoToggle.textContent = 'Iniciar';
    } else if (snap.progressRatio > 0) {
      el.pomoStatus.textContent = 'Pausado';
      el.btnPomoToggle.textContent = 'Retomar';
    } else {
      el.pomoStatus.textContent = snap.mode === 'focus'
        ? 'Pronto para começar'
        : snap.mode === 'shortBreak'
          ? 'Hora de descansar'
          : 'Pausa longa pronta';
      el.btnPomoToggle.textContent = 'Iniciar';
    }

    el.pomoSessionCount.textContent = snap.sessionPomodoros === 1
      ? '1 pomodoro nesta sessão'
      : snap.sessionPomodoros + ' pomodoros nesta sessão';

    if (snap.unsavedFocusSeconds > 0) {
      el.btnPomoSaveExit.disabled = false;
      el.btnPomoSaveExit.textContent = 'Salvar ' + Cycle.formatClock(snap.unsavedFocusSeconds) + ' e sair';
    } else {
      el.btnPomoSaveExit.disabled = true;
      el.btnPomoSaveExit.textContent = 'Salvar e sair';
    }

    if (activeSubjectId && !el.pomoModal.classList.contains('hidden')) {
      var subject = findSubject(activeSubjectId);
      var prefix = subject ? subject.name + ' — ' : '';
      document.title = formattedClock + ' • ' + prefix + BASE_TITLE;
    }
  }

  // Event Binding
  function bindEvents() {
    // Stepper navigation
    el.stepNavButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = btn.getAttribute('data-step-nav');
        if (target === 'hours' || target === 'subjects' || (target === 'dashboard' && state.subjects.length > 0)) {
          setStep(target);
        }
      });
    });

    el.btnHeaderEdit.addEventListener('click', function () {
      setStep('subjects');
    });

    el.btnHeaderReset.addEventListener('click', function () {
      el.resetConfirmBar.classList.remove('hidden');
      el.resetConfirmBar.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    el.btnThemeToggle.addEventListener('click', toggleTheme);

    // Step 1
    el.presetChips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        var preset = Number(chip.getAttribute('data-hours-preset'));
        el.weeklyHoursInput.value = String(preset);
        showHoursError('');
        syncPresetChips(preset);
      });
    });

    el.weeklyHoursInput.addEventListener('input', function () {
      showHoursError('');
      syncPresetChips(el.weeklyHoursInput.value);
    });

    el.hoursForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var parsed = parseWeeklyHoursInput(el.weeklyHoursInput.value);
      if (!parsed.valid) {
        showHoursError(parsed.message);
        el.weeklyHoursInput.focus();
        return;
      }
      showHoursError('');
      state.weeklyHours = parsed.value;
      setStep('subjects');
    });

    // Step 2
    el.btnChangeHours.addEventListener('click', function () {
      setStep('hours');
    });

    el.addDifficultyButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedAddDifficulty = btn.getAttribute('data-difficulty');
        el.addDifficultyButtons.forEach(function (b) {
          var isSelected = b === btn;
          b.classList.toggle('active', isSelected);
          b.setAttribute('aria-checked', isSelected ? 'true' : 'false');
        });
      });
    });

    el.addWeightButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedAddWeight = Cycle.sanitizeWeight(btn.getAttribute('data-weight'));
        el.addWeightButtons.forEach(function (b) {
          var isSelected = b === btn;
          b.classList.toggle('active', isSelected);
          b.setAttribute('aria-checked', isSelected ? 'true' : 'false');
        });
      });
    });

    el.subjectForm.addEventListener('submit', function (event) {
      event.preventDefault();
      addSubject(el.subjectNameInput.value, selectedAddDifficulty, selectedAddWeight);
    });

    el.subjectNameInput.addEventListener('input', function () {
      if (!el.subjectError.classList.contains('hidden')) {
        showSubjectError('');
      }
    });

    el.btnBackToHours.addEventListener('click', function () {
      setStep('hours');
    });

    el.btnGoDashboard.addEventListener('click', function () {
      if (state.subjects.length === 0) {
        showSubjectError('Adicione pelo menos uma matéria para ver seu ciclo.');
        return;
      }
      setStep('dashboard');
    });

    // Step 3
    el.btnDashboardEditHours.addEventListener('click', function () {
      setStep('hours');
    });

    el.btnEditCycle.addEventListener('click', function () {
      setStep('subjects');
    });

    el.btnResetWeek.addEventListener('click', function () {
      el.resetConfirmBar.classList.remove('hidden');
      el.resetConfirmBar.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    el.btnCancelReset.addEventListener('click', function () {
      el.resetConfirmBar.classList.add('hidden');
    });

    el.btnConfirmReset.addEventListener('click', function () {
      state.subjects.forEach(function (s) {
        s.studiedSeconds = 0;
        s.completedPomodoros = 0;
      });
      el.resetConfirmBar.classList.add('hidden');
      persist();
      renderDashboardStep();
    });

    // Pomodoro Modal controls
    el.btnPomoClose.addEventListener('click', requestClosePomodoro);

    el.pomoModal.addEventListener('click', function (event) {
      if (event.target === el.pomoModal) {
        requestClosePomodoro();
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !el.pomoModal.classList.contains('hidden')) {
        requestClosePomodoro();
      }
    });

    el.btnUnsavedSave.addEventListener('click', handleSaveAndExit);

    el.btnUnsavedDiscard.addEventListener('click', function () {
      if (pomodoro) {
        pomodoro.discardUnsavedFocus();
      }
      finalizeClosePomodoro();
    });

    el.btnUnsavedContinue.addEventListener('click', function () {
      el.pomoUnsavedBar.classList.add('hidden');
    });

    el.btnPomoSound.addEventListener('click', function () {
      state.pomodoroConfig.soundEnabled = !state.pomodoroConfig.soundEnabled;
      persist();
      syncSoundButtonUI();
      if (pomodoro) {
        pomodoro.configure(state.pomodoroConfig);
      }
    });

    el.btnPomoSettings.addEventListener('click', function () {
      var isHidden = el.pomoSettingsPanel.classList.contains('hidden');
      el.pomoSettingsPanel.classList.toggle('hidden', !isHidden);
      el.btnPomoSettings.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
    });

    el.pomoPresetButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var parts = btn.getAttribute('data-pomo-preset').split(',');
        el.cfgFocusMin.value = parts[0];
        el.cfgShortMin.value = parts[1];
        el.cfgLongMin.value = parts[2];
      });
    });

    el.btnTestPomoSound.addEventListener('click', function () {
      if (pomodoro) {
        pomodoro.playChime(true);
      }
    });

    el.btnSavePomoConfig.addEventListener('click', function () {
      var focusMin = Math.min(120, Math.max(1, Math.round(Number(el.cfgFocusMin.value) || 25)));
      var shortBreakMin = Math.min(60, Math.max(1, Math.round(Number(el.cfgShortMin.value) || 5)));
      var longBreakMin = Math.min(90, Math.max(1, Math.round(Number(el.cfgLongMin.value) || 15)));

      state.pomodoroConfig.focusMin = focusMin;
      state.pomodoroConfig.shortBreakMin = shortBreakMin;
      state.pomodoroConfig.longBreakMin = longBreakMin;
      persist();
      syncConfigInputs();

      if (pomodoro) {
        pomodoro.configure(state.pomodoroConfig);
      }
      if (state.step === 'dashboard') {
        renderDashboardStep();
      }
      el.pomoSettingsPanel.classList.add('hidden');
      el.btnPomoSettings.setAttribute('aria-expanded', 'false');
    });

    el.pomoTabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        if (!pomodoro) {
          return;
        }
        el.pomoCompleteBanner.classList.add('hidden');
        el.pomoUnsavedBar.classList.add('hidden');
        pomodoro.setMode(tab.getAttribute('data-pomo-mode'));
      });
    });

    el.btnPomoToggle.addEventListener('click', function () {
      if (!pomodoro) {
        return;
      }
      el.pomoCompleteBanner.classList.add('hidden');
      el.pomoUnsavedBar.classList.add('hidden');
      var snap = pomodoro.getState();
      if (snap.isRunning) {
        pomodoro.pause();
      } else {
        pomodoro.start();
      }
    });

    el.btnPomoReset.addEventListener('click', function () {
      if (!pomodoro) {
        return;
      }
      el.pomoCompleteBanner.classList.add('hidden');
      el.pomoUnsavedBar.classList.add('hidden');
      pomodoro.reset({ clearUnsaved: false });
    });

    el.btnPomoSaveExit.addEventListener('click', handleSaveAndExit);

    el.btnPomoNextAction.addEventListener('click', function () {
      if (!pomodoro) {
        return;
      }
      el.pomoCompleteBanner.classList.add('hidden');
      pomodoro.setMode(suggestedNextMode);
      pomodoro.start();
    });
  }

  function init() {
    applyTheme();
    el.pomoRingProgress.style.strokeDasharray = String(RING_CIRCUMFERENCE);
    el.pomoRingProgress.style.strokeDashoffset = '0';
    bindEvents();
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);

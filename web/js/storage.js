(function (global) {
  'use strict';

  var STORAGE_KEY = 'study-cycle-mvp:v1';
  var VALID_STEPS = { hours: true, subjects: true, dashboard: true };
  var VALID_DIFFICULTIES = { easy: true, medium: true, hard: true };

  function getDefaultState() {
    return {
      step: 'hours',
      weeklyHours: 20,
      subjects: [],
      theme: null,
      pomodoroConfig: {
        focusMin: 25,
        shortBreakMin: 5,
        longBreakMin: 15,
        soundEnabled: true
      }
    };
  }

  function clampNumber(value, min, max, fallback) {
    var num = Number(value);
    if (!Number.isFinite(num)) {
      return fallback;
    }
    return Math.min(max, Math.max(min, num));
  }

  function sanitizeSubject(raw, index) {
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    var name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name) {
      return null;
    }
    var id = typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : 'subj-' + Date.now() + '-' + index;
    var difficulty = VALID_DIFFICULTIES[raw.difficulty] ? raw.difficulty : 'medium';
    var weight = Math.round(clampNumber(raw.weight, 1, 5, 1));
    var studiedSeconds = Math.max(0, Math.floor(Number(raw.studiedSeconds) || 0));
    var completedPomodoros = Math.max(0, Math.floor(Number(raw.completedPomodoros) || 0));
    var colorFallback = global.StudyCycle && global.StudyCycle.Cycle
      ? global.StudyCycle.Cycle.getNextColor(index)
      : '#4f46e5';
    var color = typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color)
      ? raw.color
      : colorFallback;

    return {
      id: id,
      name: name.slice(0, 80),
      difficulty: difficulty,
      weight: weight,
      studiedSeconds: studiedSeconds,
      completedPomodoros: completedPomodoros,
      color: color
    };
  }

  function sanitizeConfig(raw) {
    var defaults = getDefaultState().pomodoroConfig;
    if (!raw || typeof raw !== 'object') {
      return defaults;
    }
    return {
      focusMin: Math.round(clampNumber(raw.focusMin, 1, 120, defaults.focusMin)),
      shortBreakMin: Math.round(clampNumber(raw.shortBreakMin, 1, 60, defaults.shortBreakMin)),
      longBreakMin: Math.round(clampNumber(raw.longBreakMin, 1, 90, defaults.longBreakMin)),
      soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : defaults.soundEnabled
    };
  }

  function loadState() {
    var defaults = getDefaultState();
    try {
      var rawText = global.localStorage.getItem(STORAGE_KEY);
      if (!rawText) {
        return defaults;
      }
      var parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object') {
        return defaults;
      }

      var weeklyHours = clampNumber(parsed.weeklyHours, 0.5, 168, defaults.weeklyHours);
      var rawSubjects = Array.isArray(parsed.subjects) ? parsed.subjects : [];
      var subjects = [];
      for (var i = 0; i < rawSubjects.length; i++) {
        var sanitized = sanitizeSubject(rawSubjects[i], i);
        if (sanitized) {
          subjects.push(sanitized);
        }
      }

      var step = VALID_STEPS[parsed.step] ? parsed.step : null;
      if (!step) {
        step = weeklyHours > 0 && subjects.length > 0 ? 'dashboard' : 'hours';
      }
      if (step === 'dashboard' && subjects.length === 0) {
        step = 'subjects';
      }

      var theme = parsed.theme === 'dark' || parsed.theme === 'light' ? parsed.theme : null;

      return {
        step: step,
        weeklyHours: weeklyHours,
        subjects: subjects,
        theme: theme,
        pomodoroConfig: sanitizeConfig(parsed.pomodoroConfig)
      };
    } catch (_err) {
      return defaults;
    }
  }

  function saveState(state) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (_err) {
      return false;
    }
  }

  function clearState() {
    try {
      global.localStorage.removeItem(STORAGE_KEY);
      return true;
    } catch (_err) {
      return false;
    }
  }

  global.StudyCycle = global.StudyCycle || {};
  global.StudyCycle.Storage = {
    STORAGE_KEY: STORAGE_KEY,
    getDefaultState: getDefaultState,
    loadState: loadState,
    saveState: saveState,
    clearState: clearState
  };
})(window);

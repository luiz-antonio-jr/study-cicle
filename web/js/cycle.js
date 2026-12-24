(function (global) {
  'use strict';

  var DIFFICULTIES = {
    easy: { key: 'easy', label: 'Fácil', factor: 1 },
    medium: { key: 'medium', label: 'Média', factor: 2 },
    hard: { key: 'hard', label: 'Difícil', factor: 3 }
  };

  var DIFFICULTY_ORDER = ['easy', 'medium', 'hard'];
  var WEIGHT_OPTIONS = [1, 2, 3, 4, 5];
  var DEFAULT_WEIGHT = 1;

  var SUBJECT_COLORS = [
    '#4f46e5', // indigo
    '#0d9488', // teal
    '#d97706', // amber
    '#e11d48', // rose
    '#059669', // emerald
    '#7c3aed', // violet
    '#0284c7', // sky
    '#ea580c', // orange
    '#c026d3', // fuchsia
    '#0891b2'  // cyan
  ];

  function getDifficulty(key) {
    return DIFFICULTIES[key] || DIFFICULTIES.medium;
  }

  function sanitizeWeight(value) {
    var num = Number(value);
    if (!Number.isFinite(num)) {
      return DEFAULT_WEIGHT;
    }
    var rounded = Math.round(num);
    return Math.min(5, Math.max(1, rounded));
  }

  function getNextColor(index) {
    var safeIndex = Math.max(0, Math.floor(Number(index) || 0));
    return SUBJECT_COLORS[safeIndex % SUBJECT_COLORS.length];
  }

  /**
   * Distributes weeklyHours across subjects proportionally by (difficultyFactor * weight)
   * using the Largest Remainder Method (Hamilton's method) on integer minutes,
   * guaranteeing sum(allocatedMinutes) === totalMinutes with zero drift.
   */
  function calculateCycle(weeklyHours, subjects, focusMinutes) {
    var hours = Number(weeklyHours);
    var totalMinutes = Number.isFinite(hours) && hours > 0 ? Math.round(hours * 60) : 0;
    var list = Array.isArray(subjects) ? subjects : [];
    var focusMin = Number.isFinite(Number(focusMinutes)) && Number(focusMinutes) > 0
      ? Number(focusMinutes)
      : 25;

    if (totalMinutes <= 0 || list.length === 0) {
      return {
        totalMinutes: totalMinutes,
        totalScore: 0,
        items: []
      };
    }

    var totalScore = 0;
    var enriched = list.map(function (subject, index) {
      var diff = getDifficulty(subject.difficulty);
      var weight = sanitizeWeight(subject.weight);
      var score = diff.factor * weight;
      totalScore += score;
      return {
        subject: subject,
        diff: diff,
        weight: weight,
        score: score,
        index: index
      };
    });

    var allocations = enriched.map(function (entry) {
      var exact = (totalMinutes * entry.score) / totalScore;
      var base = Math.floor(exact);
      return {
        index: entry.index,
        score: entry.score,
        weight: entry.weight,
        difficultyFactor: entry.diff.factor,
        base: base,
        remainder: exact - base
      };
    });

    var baseSum = allocations.reduce(function (acc, item) {
      return acc + item.base;
    }, 0);
    var leftToDistribute = totalMinutes - baseSum;

    var sortedForRemainder = allocations.slice().sort(function (a, b) {
      if (Math.abs(b.remainder - a.remainder) > 1e-9) {
        return b.remainder - a.remainder;
      }
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      if (b.weight !== a.weight) {
        return b.weight - a.weight;
      }
      if (b.difficultyFactor !== a.difficultyFactor) {
        return b.difficultyFactor - a.difficultyFactor;
      }
      return a.index - b.index;
    });

    for (var i = 0; i < leftToDistribute && i < sortedForRemainder.length; i++) {
      sortedForRemainder[i].base += 1;
    }

    var minutesByIndex = {};
    allocations.forEach(function (item) {
      minutesByIndex[item.index] = item.base;
    });

    var items = enriched.map(function (entry) {
      var s = entry.subject;
      var allocatedMinutes = minutesByIndex[entry.index];
      var allocatedSeconds = allocatedMinutes * 60;
      var studiedSeconds = Math.max(0, Math.floor(Number(s.studiedSeconds) || 0));
      var completedPomodoros = Math.max(0, Math.floor(Number(s.completedPomodoros) || 0));
      var percentage = totalMinutes > 0 ? (allocatedMinutes / totalMinutes) * 100 : 0;
      var progressPercent = allocatedSeconds > 0
        ? Math.min(100, (studiedSeconds / allocatedSeconds) * 100)
        : 0;
      var remainingSeconds = Math.max(0, allocatedSeconds - studiedSeconds);
      var estimatedPomodoros = allocatedMinutes > 0
        ? Math.max(1, Math.round(allocatedMinutes / focusMin))
        : 0;

      return {
        id: s.id,
        name: s.name,
        difficulty: entry.diff.key,
        difficultyLabel: entry.diff.label,
        difficultyFactor: entry.diff.factor,
        weight: entry.weight,
        score: entry.score,
        color: s.color || getNextColor(entry.index),
        studiedSeconds: studiedSeconds,
        completedPomodoros: completedPomodoros,
        allocatedMinutes: allocatedMinutes,
        allocatedSeconds: allocatedSeconds,
        percentage: percentage,
        progressPercent: progressPercent,
        remainingSeconds: remainingSeconds,
        estimatedPomodoros: estimatedPomodoros
      };
    });

    return {
      totalMinutes: totalMinutes,
      totalScore: totalScore,
      items: items
    };
  }

  function pad2(value) {
    return String(Math.floor(Math.max(0, value))).padStart(2, '0');
  }

  function formatMinutes(totalMinutes) {
    var mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
    var hours = Math.floor(mins / 60);
    var remainder = mins % 60;

    if (hours > 0) {
      return hours + 'h ' + pad2(remainder) + 'min';
    }
    return remainder + 'min';
  }

  function formatDurationSeconds(totalSeconds) {
    var secs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    if (secs === 0) {
      return '0min';
    }
    if (secs < 60) {
      return secs + 's';
    }
    var totalMinutes = Math.floor(secs / 60);
    return formatMinutes(totalMinutes);
  }

  function formatClock(totalSeconds) {
    var secs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    var minutes = Math.floor(secs / 60);
    var seconds = secs % 60;
    return pad2(minutes) + ':' + pad2(seconds);
  }

  global.StudyCycle = global.StudyCycle || {};
  global.StudyCycle.Cycle = {
    DIFFICULTIES: DIFFICULTIES,
    DIFFICULTY_ORDER: DIFFICULTY_ORDER,
    WEIGHT_OPTIONS: WEIGHT_OPTIONS,
    DEFAULT_WEIGHT: DEFAULT_WEIGHT,
    SUBJECT_COLORS: SUBJECT_COLORS,
    getDifficulty: getDifficulty,
    sanitizeWeight: sanitizeWeight,
    getNextColor: getNextColor,
    calculateCycle: calculateCycle,
    formatMinutes: formatMinutes,
    formatDurationSeconds: formatDurationSeconds,
    formatClock: formatClock
  };
})(window);

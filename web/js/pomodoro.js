(function (global) {
  'use strict';

  function createPomodoro(options) {
    var opts = options || {};
    var onTick = typeof opts.onTick === 'function' ? opts.onTick : function () {};
    var onComplete = typeof opts.onComplete === 'function' ? opts.onComplete : function () {};

    var config = {
      focusMin: 25,
      shortBreakMin: 5,
      longBreakMin: 15,
      soundEnabled: true
    };

    var mode = 'focus'; // 'focus' | 'shortBreak' | 'longBreak'
    var isRunning = false;
    var totalDurationMs = getModeDurationMs(mode);
    var remainingMs = totalDurationMs;
    var endTimestamp = null;
    var lastTickTimestamp = null;
    var intervalId = null;
    var unsavedFocusMs = 0;
    var sessionPomodoros = 0;
    var audioCtx = null;
    var alarmWavUrl = null;
    var ALARM_NOTES = [
      { freq: 523.25, start: 0.00, duration: 0.34 }, // C5
      { freq: 659.25, start: 0.14, duration: 0.36 }, // E5
      { freq: 783.99, start: 0.28, duration: 0.48 }, // G5
      { freq: 523.25, start: 0.86, duration: 0.34 }, // C5
      { freq: 659.25, start: 1.00, duration: 0.36 }, // E5
      { freq: 783.99, start: 1.14, duration: 0.56 }  // G5
    ];

    function getModeDurationMs(targetMode) {
      if (targetMode === 'shortBreak') {
        return config.shortBreakMin * 60 * 1000;
      }
      if (targetMode === 'longBreak') {
        return config.longBreakMin * 60 * 1000;
      }
      return config.focusMin * 60 * 1000;
    }

    function ensureAudioContext() {
      try {
        if (!audioCtx) {
          var AudioCtor = global.AudioContext || global.webkitAudioContext;
          if (AudioCtor) {
            audioCtx = new AudioCtor();
          }
        }
        if (audioCtx && audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
          audioCtx.resume().catch(function () {});
        }
      } catch (_err) {
        audioCtx = null;
      }
      return audioCtx;
    }

    function unlockAudio() {
      var ctx = ensureAudioContext();
      if (!ctx) {
        return;
      }
      try {
        // Play a 1-sample silent buffer inside the user gesture to satisfy autoplay policies
        var buffer = ctx.createBuffer(1, 1, 22050);
        var source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
      } catch (_err) {
        // Ignore unlock errors
      }
    }

    function getAlarmWavDataUrl() {
      if (alarmWavUrl) {
        return alarmWavUrl;
      }
      var sampleRate = 22050;
      var durationSecs = 1.75;
      var numSamples = Math.floor(sampleRate * durationSecs);
      var dataBytes = numSamples * 2;
      var buffer = new ArrayBuffer(44 + dataBytes);
      var view = new DataView(buffer);

      function writeStr(offset, str) {
        for (var i = 0; i < str.length; i++) {
          view.setUint8(offset + i, str.charCodeAt(i));
        }
      }

      writeStr(0, 'RIFF');
      view.setUint32(4, 36 + dataBytes, true);
      writeStr(8, 'WAVE');
      writeStr(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, sampleRate, true);
      view.setUint32(28, sampleRate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      writeStr(36, 'data');
      view.setUint32(40, dataBytes, true);

      var twoPi = Math.PI * 2;
      for (var i = 0; i < numSamples; i++) {
        var t = i / sampleRate;
        var sample = 0;
        for (var n = 0; n < ALARM_NOTES.length; n++) {
          var note = ALARM_NOTES[n];
          var local = t - note.start;
          if (local >= 0 && local <= note.duration) {
            var attack = Math.min(1, local / 0.012);
            var decay = Math.exp(-local * 5.2);
            var env = attack * decay;
            var wave = Math.sin(twoPi * note.freq * local) +
              0.25 * Math.sin(twoPi * note.freq * 2 * local);
            sample += 0.36 * env * wave;
          }
        }
        var clamped = Math.max(-0.95, Math.min(0.95, sample));
        view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
      }

      var bytes = new Uint8Array(buffer);
      var binary = '';
      for (var b = 0; b < bytes.length; b++) {
        binary += String.fromCharCode(bytes[b]);
      }
      alarmWavUrl = 'data:audio/wav;base64,' + global.btoa(binary);
      return alarmWavUrl;
    }

    function playHtmlAudioFallback() {
      try {
        if (typeof global.Audio !== 'function') {
          return;
        }
        var audio = new global.Audio(getAlarmWavDataUrl());
        audio.volume = 0.85;
        var playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(function () {});
        }
      } catch (_err) {
        // Ignore fallback audio errors in restricted/headless environments
      }
    }

    function scheduleWebAudioNotes(ctx) {
      var now = ctx.currentTime + 0.01;
      ALARM_NOTES.forEach(function (note) {
        var osc = ctx.createOscillator();
        var harmonic = ctx.createOscillator();
        var gain = ctx.createGain();
        var harmonicGain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(note.freq, now + note.start);

        harmonic.type = 'sine';
        harmonic.frequency.setValueAtTime(note.freq * 2, now + note.start);
        harmonicGain.gain.setValueAtTime(0.25, now + note.start);

        gain.gain.setValueAtTime(0.0001, now + note.start);
        gain.gain.exponentialRampToValueAtTime(0.42, now + note.start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);

        osc.connect(gain);
        harmonic.connect(harmonicGain);
        harmonicGain.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + note.start);
        harmonic.start(now + note.start);
        osc.stop(now + note.start + note.duration + 0.04);
        harmonic.stop(now + note.start + note.duration + 0.04);
      });
    }

    function playWebAudioChime() {
      try {
        var ctx = ensureAudioContext();
        if (!ctx) {
          playHtmlAudioFallback();
          return;
        }
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          ctx.resume().then(function () {
            if (ctx.state === 'running') {
              scheduleWebAudioNotes(ctx);
            } else {
              playHtmlAudioFallback();
            }
          }).catch(function () {
            playHtmlAudioFallback();
          });
          return;
        }
        scheduleWebAudioNotes(ctx);
      } catch (_err) {
        playHtmlAudioFallback();
      }
    }

    function playChime(force) {
      if (!force && !config.soundEnabled) {
        return;
      }
      var hasTauri = Boolean(
        global.__TAURI__ &&
        global.__TAURI__.core &&
        typeof global.__TAURI__.core.invoke === 'function'
      );
      if (hasTauri) {
        global.__TAURI__.core.invoke('play_alarm').then(function (played) {
          if (!played) {
            playWebAudioChime();
          }
        }).catch(function () {
          playWebAudioChime();
        });
        return;
      }
      playWebAudioChime();
    }

    function clearTimer() {
      if (intervalId !== null) {
        global.clearInterval(intervalId);
        intervalId = null;
      }
    }

    function consumeUnsavedFocusSeconds() {
      var seconds = Math.floor(unsavedFocusMs / 1000);
      if (seconds > 0) {
        unsavedFocusMs -= seconds * 1000;
      }
      return seconds;
    }

    function getState() {
      var remainingSeconds = Math.ceil(remainingMs / 1000);
      var progressRatio = totalDurationMs > 0
        ? Math.min(1, Math.max(0, 1 - remainingMs / totalDurationMs))
        : 0;
      return {
        mode: mode,
        isRunning: isRunning,
        remainingMs: remainingMs,
        remainingSeconds: remainingSeconds,
        totalDurationMs: totalDurationMs,
        progressRatio: progressRatio,
        unsavedFocusSeconds: Math.floor(unsavedFocusMs / 1000),
        sessionPomodoros: sessionPomodoros,
        config: {
          focusMin: config.focusMin,
          shortBreakMin: config.shortBreakMin,
          longBreakMin: config.longBreakMin,
          soundEnabled: config.soundEnabled
        }
      };
    }

    function syncClock() {
      if (!isRunning || endTimestamp === null || lastTickTimestamp === null) {
        return false;
      }
      var now = Date.now();
      var elapsed = Math.max(0, now - lastTickTimestamp);
      var consumed = Math.min(elapsed, remainingMs);

      if (mode === 'focus' && consumed > 0) {
        unsavedFocusMs += consumed;
      }

      lastTickTimestamp = now;
      remainingMs = Math.max(0, endTimestamp - now);

      if (remainingMs <= 0) {
        clearTimer();
        isRunning = false;
        endTimestamp = null;
        lastTickTimestamp = null;

        var finishedMode = mode;
        var creditedSeconds = 0;
        var suggestedNextMode = 'focus';

        if (finishedMode === 'focus') {
          creditedSeconds = consumeUnsavedFocusSeconds();
          sessionPomodoros += 1;
          suggestedNextMode = sessionPomodoros % 4 === 0 ? 'longBreak' : 'shortBreak';
        }

        playChime();
        onTick(getState());
        onComplete({
          mode: finishedMode,
          creditedSeconds: creditedSeconds,
          suggestedNextMode: suggestedNextMode
        });
        return true;
      }

      onTick(getState());
      return false;
    }

    function configure(nextConfig) {
      if (!nextConfig || typeof nextConfig !== 'object') {
        return;
      }
      var f = Number(nextConfig.focusMin);
      var sb = Number(nextConfig.shortBreakMin);
      var lb = Number(nextConfig.longBreakMin);
      if (Number.isFinite(f) && f >= 1 && f <= 120) {
        config.focusMin = Math.round(f);
      }
      if (Number.isFinite(sb) && sb >= 1 && sb <= 60) {
        config.shortBreakMin = Math.round(sb);
      }
      if (Number.isFinite(lb) && lb >= 1 && lb <= 90) {
        config.longBreakMin = Math.round(lb);
      }
      if (typeof nextConfig.soundEnabled === 'boolean') {
        config.soundEnabled = nextConfig.soundEnabled;
      }

      if (!isRunning) {
        totalDurationMs = getModeDurationMs(mode);
        remainingMs = totalDurationMs;
      }
      onTick(getState());
    }

    function pause() {
      if (!isRunning) {
        return;
      }
      var completed = syncClock();
      if (!completed) {
        clearTimer();
        isRunning = false;
        endTimestamp = null;
        lastTickTimestamp = null;
        onTick(getState());
      }
    }

    function start() {
      if (isRunning) {
        return;
      }
      unlockAudio();
      if (remainingMs <= 0) {
        totalDurationMs = getModeDurationMs(mode);
        remainingMs = totalDurationMs;
      }
      var now = Date.now();
      isRunning = true;
      endTimestamp = now + remainingMs;
      lastTickTimestamp = now;
      clearTimer();
      intervalId = global.setInterval(syncClock, 250);
      onTick(getState());
    }

    function setMode(nextMode) {
      if (nextMode !== 'focus' && nextMode !== 'shortBreak' && nextMode !== 'longBreak') {
        return;
      }
      pause();
      mode = nextMode;
      totalDurationMs = getModeDurationMs(mode);
      remainingMs = totalDurationMs;
      onTick(getState());
    }

    function reset(resetOpts) {
      clearTimer();
      isRunning = false;
      endTimestamp = null;
      lastTickTimestamp = null;
      totalDurationMs = getModeDurationMs(mode);
      remainingMs = totalDurationMs;
      if (resetOpts && resetOpts.clearUnsaved) {
        unsavedFocusMs = 0;
      }
      onTick(getState());
    }

    function resetSession() {
      clearTimer();
      isRunning = false;
      mode = 'focus';
      totalDurationMs = getModeDurationMs(mode);
      remainingMs = totalDurationMs;
      endTimestamp = null;
      lastTickTimestamp = null;
      unsavedFocusMs = 0;
      sessionPomodoros = 0;
      onTick(getState());
    }

    function discardUnsavedFocus() {
      unsavedFocusMs = 0;
      onTick(getState());
    }

    function destroy() {
      clearTimer();
      isRunning = false;
      endTimestamp = null;
      lastTickTimestamp = null;
    }

    if (opts.config) {
      configure(opts.config);
    }

    return {
      configure: configure,
      setMode: setMode,
      start: start,
      pause: pause,
      reset: reset,
      resetSession: resetSession,
      consumeUnsavedFocusSeconds: consumeUnsavedFocusSeconds,
      discardUnsavedFocus: discardUnsavedFocus,
      getState: getState,
      playChime: playChime,
      destroy: destroy
    };
  }

  global.StudyCycle = global.StudyCycle || {};
  global.StudyCycle.Pomodoro = {
    createPomodoro: createPomodoro
  };
})(window);

export interface AlarmNote {
  readonly freq: number;
  readonly start: number;
  readonly duration: number;
}

export const ALARM_NOTES: readonly AlarmNote[] = [
  { freq: 523.25, start: 0.0, duration: 0.34 }, // C5
  { freq: 659.25, start: 0.14, duration: 0.36 }, // E5
  { freq: 783.99, start: 0.28, duration: 0.48 }, // G5
  { freq: 523.25, start: 0.86, duration: 0.34 }, // C5
  { freq: 659.25, start: 1.0, duration: 0.36 }, // E5
  { freq: 783.99, start: 1.14, duration: 0.56 }, // G5
];

type AudioContextCtor = new () => AudioContext;

export interface AlarmService {
  unlockAudio(): void;
  playChime(soundEnabled: boolean, force?: boolean): Promise<void>;
}

export interface AlarmServiceDeps {
  invokeTauri?: ((command: string) => Promise<unknown>) | null;
  playWebAudio?: (() => void) | null;
  getAudioContextCtor?: () => AudioContextCtor | undefined;
  AudioCtor?: typeof Audio | undefined;
}

let cachedWavUrl: string | null = null;

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

export function buildAlarmWavDataUrl(): string {
  if (cachedWavUrl) {
    return cachedWavUrl;
  }

  const sampleRate = 22_050;
  const durationSecs = 1.75;
  const numSamples = Math.floor(sampleRate * durationSecs);
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);

  const twoPi = Math.PI * 2;
  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    let sample = 0;
    for (const note of ALARM_NOTES) {
      const local = t - note.start;
      if (local >= 0 && local <= note.duration) {
        const attack = Math.min(1, local / 0.012);
        const decay = Math.exp(-local * 5.2);
        const env = attack * decay;
        const wave =
          Math.sin(twoPi * note.freq * local) + 0.25 * Math.sin(twoPi * note.freq * 2 * local);
        sample += 0.36 * env * wave;
      }
    }
    const clamped = Math.max(-0.95, Math.min(0.95, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32_767), true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  cachedWavUrl = `data:audio/wav;base64,${btoa(binary)}`;
  return cachedWavUrl;
}

function getDefaultAudioContextCtor(): AudioContextCtor | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  const win = window as Window & {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext;
}

function getDefaultTauriInvoke(): ((command: string) => Promise<unknown>) | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const invoke = window.__TAURI__?.core?.invoke;
  return typeof invoke === 'function' ? (command) => invoke(command) : null;
}

function scheduleWebAudioNotes(ctx: AudioContext): void {
  const now = ctx.currentTime + 0.01;
  for (const note of ALARM_NOTES) {
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const gain = ctx.createGain();
    const harmonicGain = ctx.createGain();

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
  }
}

export function createAlarmService(deps: AlarmServiceDeps = {}): AlarmService {
  let audioCtx: AudioContext | null = null;
  const getAudioContextCtor = deps.getAudioContextCtor ?? getDefaultAudioContextCtor;
  const AudioCtor =
    deps.AudioCtor !== undefined ? deps.AudioCtor : typeof Audio === 'function' ? Audio : undefined;

  function ensureAudioContext(): AudioContext | null {
    try {
      if (!audioCtx) {
        const Ctor = getAudioContextCtor();
        if (Ctor) {
          audioCtx = new Ctor();
        }
      }
      if (audioCtx && audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
        audioCtx.resume().catch(() => {});
      }
    } catch {
      audioCtx = null;
    }
    return audioCtx;
  }

  function unlockAudio(): void {
    const ctx = ensureAudioContext();
    if (!ctx) {
      return;
    }
    try {
      // Play a 1-sample silent buffer inside the user gesture to satisfy autoplay policies
      const buffer = ctx.createBuffer(1, 1, 22_050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    } catch {
      // Ignore unlock errors in restricted environments
    }
  }

  function playHtmlAudioFallback(): void {
    try {
      if (typeof AudioCtor !== 'function') {
        return;
      }
      const audio = new AudioCtor(buildAlarmWavDataUrl());
      audio.volume = 0.85;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {});
      }
    } catch {
      // Ignore fallback audio errors in restricted/headless environments
    }
  }

  function playDefaultWebAudio(): void {
    try {
      const ctx = ensureAudioContext();
      if (!ctx) {
        playHtmlAudioFallback();
        return;
      }
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx
          .resume()
          .then(() => {
            if (ctx.state === 'running') {
              scheduleWebAudioNotes(ctx);
            } else {
              playHtmlAudioFallback();
            }
          })
          .catch(() => {
            playHtmlAudioFallback();
          });
        return;
      }
      scheduleWebAudioNotes(ctx);
    } catch {
      playHtmlAudioFallback();
    }
  }

  const playWebAudio = deps.playWebAudio ?? playDefaultWebAudio;

  async function playChime(soundEnabled: boolean, force = false): Promise<void> {
    if (!force && !soundEnabled) {
      return;
    }

    const invokeTauri = deps.invokeTauri !== undefined ? deps.invokeTauri : getDefaultTauriInvoke();
    if (invokeTauri) {
      try {
        const played = await invokeTauri('play_alarm');
        if (played) {
          return;
        }
      } catch {
        // Fall through to Web Audio fallback
      }
    }

    playWebAudio();
  }

  return {
    unlockAudio,
    playChime,
  };
}

type SoundKind = "move" | "capture" | "check" | "end";

interface Knock {
  freq: number;
  decay: number;
  noise: number;
  gain: number;
}

let context: AudioContext | null = null;
let enabled = true;
let last: SoundKind | null = null;
const recent: SoundKind[] = [];

function contextConstructor(): (new () => AudioContext) | null {
  const host = globalThis as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return host.AudioContext ?? host.webkitAudioContext ?? null;
}

function preferPlaybackSession(): void {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (!session) return;
  try {
    session.type = "playback";
  } catch {
    // Older browsers ignore the audio session hint.
  }
}

function ensureContext(): AudioContext | null {
  const Ctor = contextConstructor();
  if (!Ctor) return null;
  if (!context) context = new Ctor();
  return context;
}

function noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function knock(ctx: AudioContext, time: number, spec: Knock): void {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer(ctx, spec.decay + 0.03);
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(spec.freq * 1.7, time);
  filter.Q.setValueAtTime(1.1, time);
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(Math.max(0.001, spec.gain * spec.noise), time);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, time + spec.decay * 0.55);
  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noise.start(time);
  noise.stop(time + spec.decay + 0.02);

  const body = ctx.createOscillator();
  body.type = "triangle";
  body.frequency.setValueAtTime(spec.freq, time);
  body.frequency.exponentialRampToValueAtTime(Math.max(40, spec.freq * 0.52), time + spec.decay);
  const bodyGain = ctx.createGain();
  bodyGain.gain.setValueAtTime(Math.max(0.001, spec.gain * 0.42), time);
  bodyGain.gain.exponentialRampToValueAtTime(0.001, time + spec.decay);
  body.connect(bodyGain);
  bodyGain.connect(ctx.destination);
  body.start(time);
  body.stop(time + spec.decay + 0.02);
}

function schedule(kind: SoundKind, ctx: AudioContext): void {
  const now = ctx.currentTime + 0.01;
  if (kind === "move") {
    knock(ctx, now, { freq: 460, decay: 0.085, noise: 0.42, gain: 0.62 });
    return;
  }
  if (kind === "capture") {
    knock(ctx, now, { freq: 190, decay: 0.15, noise: 0.62, gain: 0.9 });
    knock(ctx, now + 0.05, { freq: 130, decay: 0.12, noise: 0.34, gain: 0.48 });
    return;
  }
  if (kind === "check") {
    knock(ctx, now, { freq: 620, decay: 0.07, noise: 0.22, gain: 0.38 });
    knock(ctx, now + 0.1, { freq: 840, decay: 0.09, noise: 0.16, gain: 0.3 });
    return;
  }
  knock(ctx, now, { freq: 250, decay: 0.16, noise: 0.4, gain: 0.72 });
  knock(ctx, now + 0.15, { freq: 185, decay: 0.2, noise: 0.32, gain: 0.55 });
  knock(ctx, now + 0.32, { freq: 140, decay: 0.26, noise: 0.24, gain: 0.42 });
}

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}

export function unlockAudio(): void {
  preferPlaybackSession();
  const ctx = ensureContext();
  if (!ctx) return;
  if (ctx.state === "suspended") void ctx.resume();
  const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
  const source = ctx.createBufferSource();
  source.buffer = silent;
  source.connect(ctx.destination);
  source.start(0);
}

export function installAudioUnlock(): void {
  const unlock = () => unlockAudio();
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("touchstart", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && context?.state === "suspended") void context.resume();
  });
}

export function playBoardSound(kind: SoundKind): void {
  last = kind;
  recent.push(kind);
  if (recent.length > 12) recent.shift();
  if (!enabled) return;
  preferPlaybackSession();
  const ctx = ensureContext();
  if (!ctx) return;
  const start = () => schedule(kind, ctx);
  if (ctx.state === "suspended") {
    void ctx.resume().then(start).catch(() => undefined);
    return;
  }
  start();
}

export function audioDebug(): { state: string; last: SoundKind | null; recent: SoundKind[]; enabled: boolean } {
  return { state: context?.state ?? "none", last, recent: [...recent], enabled };
}

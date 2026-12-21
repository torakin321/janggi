type SoundKind = "move" | "capture" | "check" | "end";

const FILES: Record<SoundKind, string> = {
  move: "sounds/move.mp3",
  capture: "sounds/capture.mp3",
  check: "sounds/check.mp3",
  end: "sounds/end.mp3",
};

const KINDS = Object.keys(FILES) as SoundKind[];

let context: AudioContext | null = null;
let enabled = true;
let last: SoundKind | null = null;
const recent: SoundKind[] = [];
const buffers = new Map<SoundKind, AudioBuffer>();
const elements = new Map<SoundKind, HTMLAudioElement>();
let preloadPromise: Promise<void> | null = null;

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

function fileUrl(kind: SoundKind): string {
  return new URL(FILES[kind], document.baseURI).toString();
}

async function decodeAll(ctx: AudioContext): Promise<void> {
  await Promise.all(
    KINDS.map(async (kind) => {
      if (buffers.has(kind)) return;
      const response = await fetch(fileUrl(kind));
      if (!response.ok) throw new Error(`sound ${kind} ${response.status}`);
      const bytes = await response.arrayBuffer();
      const buffer = await ctx.decodeAudioData(bytes.slice(0));
      buffers.set(kind, buffer);
    }),
  );
}

function preload(): void {
  const ctx = ensureContext();
  if (!ctx || preloadPromise) return;
  preloadPromise = decodeAll(ctx).catch(() => {
    preloadPromise = null;
  });
}

function playBuffer(ctx: AudioContext, kind: SoundKind): void {
  const buffer = buffers.get(kind);
  if (!buffer) return;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start(0);
}

function playElement(kind: SoundKind): void {
  let audio = elements.get(kind);
  if (!audio) {
    audio = new Audio(fileUrl(kind));
    audio.preload = "auto";
    elements.set(kind, audio);
  }
  try {
    audio.pause();
    audio.currentTime = 0;
  } catch {
    // Some mobile browsers reject a seek before the file is ready.
  }
  void audio.play().catch(() => undefined);
}

function playNow(kind: SoundKind): void {
  const ctx = ensureContext();
  if (ctx && buffers.has(kind) && ctx.state === "running") {
    playBuffer(ctx, kind);
    return;
  }
  if (!ctx) {
    playElement(kind);
    return;
  }
  preload();
  const pending = preloadPromise;
  if (!pending) {
    playElement(kind);
    return;
  }
  void pending
    .then(() => {
      if (buffers.has(kind) && ctx.state === "running") playBuffer(ctx, kind);
      else playElement(kind);
    })
    .catch(() => playElement(kind));
}

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}

export function unlockAudio(): void {
  preferPlaybackSession();
  const ctx = ensureContext();
  if (ctx) {
    if (ctx.state === "suspended") void ctx.resume();
    const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
    const source = ctx.createBufferSource();
    source.buffer = silent;
    source.connect(ctx.destination);
    source.start(0);
  }
  preload();
}

export function installAudioUnlock(): void {
  const unlock = () => unlockAudio();
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("touchstart", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && context?.state === "suspended") void context.resume();
  });
  preload();
}

export function playBoardSound(kind: SoundKind): void {
  last = kind;
  recent.push(kind);
  if (recent.length > 12) recent.shift();
  if (!enabled) return;
  preferPlaybackSession();
  const ctx = ensureContext();
  if (!ctx) {
    playElement(kind);
    return;
  }
  if (ctx.state === "suspended") {
    void ctx
      .resume()
      .then(() => playNow(kind))
      .catch(() => playElement(kind));
    return;
  }
  playNow(kind);
}

export function audioDebug(): {
  state: string;
  last: SoundKind | null;
  recent: SoundKind[];
  enabled: boolean;
  loaded: boolean;
  durations: Partial<Record<SoundKind, number>>;
} {
  const durations: Partial<Record<SoundKind, number>> = {};
  for (const [kind, buffer] of buffers) durations[kind] = Number(buffer.duration.toFixed(3));
  return {
    state: context?.state ?? "none",
    last,
    recent: [...recent],
    enabled,
    loaded: buffers.size === KINDS.length,
    durations,
  };
}

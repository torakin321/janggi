type SoundKind = "move" | "capture" | "check" | "end";
type PlayRoute = "buffer" | "element";

const FILES: Record<SoundKind, string> = {
  move: "sounds/move.mp3",
  capture: "sounds/capture.mp3",
  check: "sounds/check.mp3",
  end: "sounds/end.mp3",
};

const KINDS = Object.keys(FILES) as SoundKind[];

let context: AudioContext | null = null;
let enabled = true;
let unlocked = false;
let unlocks = 0;
let last: SoundKind | null = null;
let route: PlayRoute | null = null;
const recent: SoundKind[] = [];
const raw = new Map<SoundKind, ArrayBuffer>();
const buffers = new Map<SoundKind, AudioBuffer>();
const offsets = new Map<SoundKind, number>();
const elements = new Map<SoundKind, HTMLAudioElement>();
let fetchPromise: Promise<void> | null = null;
let decodePromise: Promise<void> | null = null;

function contextConstructor(): (new (options?: AudioContextOptions) => AudioContext) | null {
  const host = globalThis as unknown as {
    AudioContext?: new (options?: AudioContextOptions) => AudioContext;
    webkitAudioContext?: new (options?: AudioContextOptions) => AudioContext;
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
  if (!context) {
    try {
      context = new Ctor({ latencyHint: "interactive" });
    } catch {
      context = new Ctor();
    }
  }
  return context;
}

function fileUrl(kind: SoundKind): string {
  return new URL(FILES[kind], document.baseURI).toString();
}

function onsetOffset(buffer: AudioBuffer): number {
  const data = buffer.getChannelData(0);
  const threshold = 0.02;
  for (let i = 0; i < data.length; i += 1) {
    if (Math.abs(data[i] ?? 0) >= threshold) {
      return Math.max(0, i / buffer.sampleRate - 0.002);
    }
  }
  return 0;
}

function fetchAll(): Promise<void> {
  if (!fetchPromise) {
    fetchPromise = Promise.all(
      KINDS.map(async (kind) => {
        if (raw.has(kind)) return;
        const response = await fetch(fileUrl(kind));
        if (!response.ok) throw new Error(`sound ${kind} ${response.status}`);
        raw.set(kind, await response.arrayBuffer());
      }),
    ).then(() => undefined);
    fetchPromise.catch(() => {
      fetchPromise = null;
    });
  }
  return fetchPromise;
}

async function decodeAll(ctx: AudioContext): Promise<void> {
  await fetchAll();
  await Promise.all(
    KINDS.map(async (kind) => {
      if (buffers.has(kind)) return;
      const bytes = raw.get(kind);
      if (!bytes) throw new Error(`sound ${kind} missing`);
      const buffer = await ctx.decodeAudioData(bytes.slice(0));
      buffers.set(kind, buffer);
      offsets.set(kind, onsetOffset(buffer));
    }),
  );
}

function decodeWhenReady(): Promise<void> {
  const ctx = ensureContext();
  if (!ctx) return Promise.reject(new Error("no audio context"));
  if (buffers.size === KINDS.length) return Promise.resolve();
  if (!decodePromise) {
    decodePromise = decodeAll(ctx).catch((error) => {
      decodePromise = null;
      throw error;
    });
  }
  return decodePromise;
}

function resumeIfNeeded(ctx: AudioContext): void {
  if (ctx.state !== "running") void ctx.resume();
}

function playBuffer(ctx: AudioContext, kind: SoundKind): void {
  const buffer = buffers.get(kind);
  if (!buffer) return;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start(0, offsets.get(kind) ?? 0);
  route = "buffer";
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
  route = "element";
  void audio.play().catch(() => undefined);
}

function playDecoded(kind: SoundKind): void {
  const ctx = ensureContext();
  if (!ctx) {
    playElement(kind);
    return;
  }
  resumeIfNeeded(ctx);
  if (buffers.has(kind)) {
    playBuffer(ctx, kind);
    return;
  }
  void decodeWhenReady()
    .then(() => {
      if (buffers.has(kind)) playBuffer(ctx, kind);
      else playElement(kind);
    })
    .catch(() => playElement(kind));
}

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}

export function unlockAudio(): void {
  const ctx = ensureContext();
  if (!ctx) {
    void fetchAll().catch(() => undefined);
    return;
  }
  resumeIfNeeded(ctx);
  if (!unlocked) {
    unlocked = true;
    unlocks += 1;
    preferPlaybackSession();
    const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
    const source = ctx.createBufferSource();
    source.buffer = silent;
    source.connect(ctx.destination);
    source.start(0);
  }
  void decodeWhenReady().catch(() => undefined);
}

export function installAudioUnlock(): void {
  const unlock = () => unlockAudio();
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("touchstart", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && context) resumeIfNeeded(context);
  });
  void fetchAll().catch(() => undefined);
}

export function playBoardSound(kind: SoundKind): void {
  last = kind;
  recent.push(kind);
  if (recent.length > 12) recent.shift();
  if (!enabled) return;
  playDecoded(kind);
}

export function audioDebug(): {
  state: string;
  last: SoundKind | null;
  recent: SoundKind[];
  enabled: boolean;
  loaded: boolean;
  unlocks: number;
  route: PlayRoute | null;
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
    unlocks,
    route,
    durations,
  };
}

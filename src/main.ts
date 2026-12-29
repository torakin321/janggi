import "./styles.css";
import { BoardView, type BoardPiece } from "./board";
import { dedication, type Lang } from "./config";
import { copy, secondsLabel, type Copy } from "./copy";
import { EngineClient, type SearchInfo } from "./engine";
import {
  SETUP_IDS,
  isPass,
  notate,
  parsePieces,
  parseSquare,
  parseUci,
  pieceAt,
  startingFen,
  type Piece,
  type PieceType,
  type SetupId,
  type Side,
} from "./fen";
import { THINK_CHOICES } from "./levels";
import { Rules, type Outcome } from "./rules";
import { DEFAULT_RULES, normalizeRules, type RuleFlags } from "./ruleflags";
import { audioDebug, installAudioUnlock, playBoardSound, setSoundEnabled, unlockAudio } from "./sound";

interface Settings {
  lang: Lang;
  human: Side;
  choSetup: SetupId;
  hanSetup: SetupId;
  level: number;
  thinkMs: number;
  flipped: boolean;
  sound: boolean;
  rules: RuleFlags;
}

interface Hist {
  uci: string;
  text: string;
}

interface LivePiece {
  id: string;
  color: Side;
  type: PieceType;
  file: number;
  rank: number;
}

interface Snapshot {
  fen: string;
  legal: string[];
  result: string;
  over: Outcome | null;
  check: boolean;
  history: string[];
  level: number;
  phase: "setup" | "play";
  engine: string;
  nnue: string;
  turn: Side;
  human: Side;
}

const STORAGE = "janggi-board-settings";

const settings = loadSettings();
let rules: Rules | null = null;
let engine: EngineClient | null = null;
let phase: "setup" | "play" = "setup";
let history: Hist[] = [];
let outcome: Outcome | null = null;
let selected: string | null = null;
let thinking = false;
let chaseNotice = false;
let rulesOpen = false;
let activeRules: RuleFlags = { ...DEFAULT_RULES };
let epoch = 0;
let engineState: "loading" | "ready" | "error" = "loading";
let engineError = "";
let live: LivePiece[] = [];
let serial = 1;
let lastSig = "";
let overlayKey = "";
let board: BoardView;

declare global {
  interface Window {
    __janggiAudio?: typeof audioDebug;
    __janggi?: {
      snapshot: () => Snapshot;
      play: (uci: string) => boolean;
      loadFen: (fen: string) => boolean;
      loadLine: (fen: string, moves: string[]) => boolean;
      setLevel: (level: number) => void;
    };
  }
}

function loadSettings(): Settings {
  const fallback: Settings = {
    lang: "ko",
    human: "cho",
    choSetup: "mssm",
    hanSetup: "mssm",
    level: 4,
    thinkMs: 2000,
    flipped: false,
    sound: true,
    rules: { ...DEFAULT_RULES },
  };
  try {
    const raw = localStorage.getItem(STORAGE);
    if (!raw) return fallback;
    const saved = JSON.parse(raw) as Partial<Settings>;
    return {
      ...fallback,
      ...saved,
      lang: saved.lang === "ja" ? "ja" : "ko",
      human: saved.human === "han" ? "han" : "cho",
      choSetup: SETUP_IDS.includes(saved.choSetup as SetupId) ? (saved.choSetup as SetupId) : "mssm",
      hanSetup: SETUP_IDS.includes(saved.hanSetup as SetupId) ? (saved.hanSetup as SetupId) : "mssm",
      level: clampLevel(saved.level ?? 4),
      thinkMs: THINK_CHOICES.includes(saved.thinkMs ?? 0) ? (saved.thinkMs as number) : 2000,
      rules: normalizeRules(saved.rules),
    };
  } catch {
    return fallback;
  }
}

function saveSettings(): void {
  localStorage.setItem(STORAGE, JSON.stringify(settings));
}

function clampLevel(level: number): number {
  return Math.min(8, Math.max(1, Math.round(level)));
}

function L(): Copy {
  return copy[settings.lang];
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, string> = {},
  ...kids: (Node | string | null | false)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else node.setAttribute(key, value);
  }
  for (const kid of kids) {
    if (kid === null || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(kid));
  }
  return node;
}

function currentFen(): string {
  if (phase === "play" && rules) return rules.fen();
  return startingFen(settings.choSetup, settings.hanSetup);
}

function freshPieces(pieces: Piece[]): void {
  live = pieces.map((piece) => ({ ...piece, id: "p" + serial++ }));
}

function samePlace(items: LivePiece[], pieces: Piece[]): boolean {
  if (items.length !== pieces.length) return false;
  return pieces.every((piece) =>
    items.some(
      (item) =>
        item.color === piece.color &&
        item.type === piece.type &&
        item.file === piece.file &&
        item.rank === piece.rank,
    ),
  );
}

function matchPieces(pieces: Piece[], prev: LivePiece[]): LivePiece[] {
  const used = new Set<string>();
  return pieces.map((piece) => {
    const found =
      prev.find(
        (item) =>
          !used.has(item.id) &&
          item.color === piece.color &&
          item.type === piece.type &&
          item.file === piece.file &&
          item.rank === piece.rank,
      ) ??
      prev.find((item) => !used.has(item.id) && item.color === piece.color && item.type === piece.type);
    if (!found) return { ...piece, id: "p" + serial++ };
    used.add(found.id);
    return { ...piece, id: found.id };
  });
}

function syncMove(uci: string): void {
  const pieces = parsePieces(currentFen());
  const parsed = parseUci(uci);
  if (!parsed || isPass(uci)) {
    live = matchPieces(pieces, live);
    return;
  }
  const moved = live.find((piece) => piece.file === parsed.from.file && piece.rank === parsed.from.rank);
  const kept = live.filter((piece) => piece !== moved && !(piece.file === parsed.to.file && piece.rank === parsed.to.rank));
  if (moved) kept.push({ ...moved, file: parsed.to.file, rank: parsed.to.rank });
  live = samePlace(kept, pieces) ? kept : matchPieces(pieces, live);
}

function announceMove(uci: string, before: string): void {
  const move = parseUci(uci);
  const captured = !!move && !isPass(uci) && !!pieceAt(before, move.to.file, move.to.rank);
  playBoardSound(captured ? "capture" : "move");
  if (outcome) {
    window.setTimeout(() => playBoardSound("end"), 140);
    return;
  }
  if (rules?.isCheck()) window.setTimeout(() => playBoardSound("check"), 90);
}

function passUci(): string | null {
  return rules?.legal().find((move) => isPass(move)) ?? null;
}

function signature(): string {
  return [
    phase,
    settings.lang,
    settings.human,
    settings.choSetup,
    settings.hanSetup,
    history.length,
    outcome ? outcome.result + outcome.reason : "",
    engineState,
    settings.sound,
    rules ? 1 : 0,
    rulesOpen ? 1 : 0,
    settings.rules.bikjang ? 1 : 0,
    settings.rules.perpetualCheck ? 1 : 0,
    settings.rules.repetition ? 1 : 0,
    settings.rules.chase ? 1 : 0,
  ].join("|");
}

function playerView(info: SearchInfo): { text: string; width: number } {
  const stm = rules?.turn() ?? "cho";
  const sign = stm === settings.human ? 1 : -1;
  if (info.mate !== null) {
    const mate = info.mate * sign;
    return { text: mate > 0 ? `+M${mate}` : `-M${Math.abs(mate)}`, width: mate > 0 ? 94 : 6 };
  }
  const cp = (info.cp ?? 0) * sign;
  const text = `${cp >= 0 ? "+" : ""}${(cp / 100).toFixed(2)}`;
  return { text, width: 50 + 46 * Math.tanh(cp / 350) };
}

function statusText(): string {
  const text = L();
  if (engineState === "error") return text.engineError;
  if (phase === "setup") return rules ? text.preview : text.loading;
  if (outcome) {
    if (outcome.result === "1/2-1/2") return text.drawTitle;
    const choWon = outcome.result === "1-0";
    const humanWon = settings.human === "cho" ? choWon : !choWon;
    return humanWon ? text.youWin : text.youLose;
  }
  if (thinking) {
    const bits = [text.aiTurn];
    if (rules?.isCheck()) bits.unshift(text.check);
    if (rules?.isBikjang()) bits.unshift(text.bikjang);
    return bits.join(" · ");
  }
  if (chaseNotice) return text.chaseForbidden;
  const bits = [rules && rules.turn() === settings.human ? text.yourTurn : text.aiTurn];
  if (rules?.isCheck()) bits.unshift(text.check);
  if (rules?.isBikjang()) bits.unshift(text.bikjang);
  return bits.join(" · ");
}

function renderBoard(): void {
  const fen = currentFen();
  const pieces = parsePieces(fen);
  if (live.length === 0) freshPieces(pieces);
  const legal = phase === "play" && rules && !thinking && !outcome && rules.turn() === settings.human ? rules.legal() : [];
  const targets = legal
    .map((uci) => {
      const move = parseUci(uci);
      if (!move || isPass(uci) || !selected || uci.slice(0, selected.length) !== selected) return null;
      if (`${"abcdefghi"[move.from.file]}${move.from.rank}` !== selected) return null;
      const target = pieceAt(fen, move.to.file, move.to.rank);
      return { file: move.to.file, rank: move.to.rank, capture: !!target };
    })
    .filter((item): item is { file: number; rank: number; capture: boolean } => !!item);
  const lastMove = history.length ? parseUci(history[history.length - 1].uci) : null;
  const last = lastMove && !isPass(history[history.length - 1].uci) ? [lastMove.from, lastMove.to] : [];
  const selectedSq = selected ? parseSquare(selected) : null;
  const viewPieces: BoardPiece[] = live.map((piece) => ({
    ...piece,
    selected: !!selectedSq && piece.file === selectedSq.file && piece.rank === selectedSq.rank,
    check: piece.type === "k" && !!rules?.isCheck() && piece.color === rules.turn() && phase === "play",
    moved: last.some((square) => square.file === piece.file && square.rank === piece.rank),
  }));
  board.update({
    flipped: settings.flipped,
    pieces: viewPieces,
    last,
    targets,
    interactive: phase === "play" && !thinking && !outcome && !!rules && rules.turn() === settings.human,
    label: L().title,
  });
}

function renderLive(): void {
  const text = L();
  const status = document.querySelector("[data-testid=status]");
  if (status) status.textContent = statusText();
  const thinkingEl = document.querySelector("[data-testid=thinking]");
  const info = engine?.lastInfo ?? null;
  if (thinkingEl) {
    if (phase !== "play") thinkingEl.textContent = "";
    else if (thinking && !info) thinkingEl.textContent = text.thinking;
    else if (info) {
      const score = playerView(info);
      const pv = info.pv.slice(0, 5).join(" ");
      thinkingEl.textContent = `${text.depth} ${info.depth} · ${score.text}${pv ? " · " + pv : ""}`;
    } else thinkingEl.textContent = "";
  }
  const meter = document.querySelector<HTMLElement>("[data-testid=eval]");
  const fill = document.querySelector<HTMLElement>("[data-fill]");
  const evalText = document.querySelector("[data-testid=eval-text]");
  if (meter && fill && evalText) {
    const show = phase === "play" && !!info;
    meter.hidden = !show;
    if (info) {
      const score = playerView(info);
      fill.style.width = `${score.width}%`;
      evalText.textContent = score.text;
    }
  }
  const levelName = document.querySelector("[data-bind=level-name]");
  if (levelName) levelName.textContent = text.levels[settings.level - 1];
  const blurb = document.querySelector("[data-bind=level-blurb]");
  if (blurb) blurb.textContent = text.blurbs[settings.level - 1];
  const range = document.querySelector<HTMLInputElement>("[data-testid=level]");
  if (range && document.activeElement !== range) range.value = String(settings.level);
  document.querySelectorAll<HTMLButtonElement>("[data-think]").forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.think === String(settings.thinkMs) ? "true" : "false");
  });
  const undo = document.querySelector<HTMLButtonElement>("[data-testid=undo]");
  if (undo) undo.disabled = history.length === 0 || phase !== "play";
  const pass = document.querySelector<HTMLButtonElement>("[data-testid=pass]");
  if (pass) pass.disabled = !passUci() || thinking || !!outcome || phase !== "play";
  const flip = document.querySelector<HTMLButtonElement>("[data-testid=flip]");
  if (flip) flip.setAttribute("aria-pressed", settings.flipped ? "true" : "false");
  const soundToggle = document.querySelector<HTMLButtonElement>("[data-testid=sound-toggle]");
  if (soundToggle) {
    soundToggle.textContent = settings.sound ? text.soundOn : text.soundOff;
    soundToggle.setAttribute("aria-pressed", settings.sound ? "true" : "false");
  }
  const rulesToggle = document.querySelector<HTMLButtonElement>("[data-testid=rules-toggle]");
  if (rulesToggle) {
    rulesToggle.textContent = text.rules;
    rulesToggle.setAttribute("aria-pressed", rulesOpen ? "true" : "false");
  }
  const badge = document.querySelector("[data-bind=engine-badge]");
  if (badge) {
    badge.textContent =
      engineState === "loading" ? text.loading : engine?.nnue === "on" ? text.nnue : engine?.nnue === "off" ? text.classical : "Fairy-Stockfish";
  }
  document.querySelector(".page")?.setAttribute("data-phase", phase);
  document.querySelector(".page")?.setAttribute("data-engine", engineState);
  document.documentElement.lang = settings.lang;
  const dedicationEl = document.querySelector("[data-testid=dedication]");
  if (dedicationEl) dedicationEl.textContent = dedication[settings.lang];
  const title = document.querySelector("h1");
  if (title) title.textContent = text.title;
  const sub = document.querySelector(".subtitle");
  if (sub) sub.textContent = text.subtitle;
  document.title = `${text.title} · ${settings.lang === "ko" ? "チャンギ" : "장기"}`;
}

function renderOverlay(): void {
  const key = outcome ? `${outcome.result}${outcome.reason}${settings.lang}` : "";
  if (key === overlayKey) return;
  overlayKey = key;
  const overlay = document.querySelector<HTMLElement>("#overlay");
  if (!overlay) return;
  overlay.hidden = !outcome;
  overlay.replaceChildren();
  if (!outcome) return;
  const text = L();
  const choWon = outcome.result === "1-0";
  const title =
    outcome.result === "1/2-1/2" ? text.drawTitle : (settings.human === "cho" ? choWon : !choWon) ? text.youWin : text.youLose;
  const heading = outcome.reason === "checkmate" ? text.mate : text.gameOver;
  overlay.append(
    el(
      "div",
      { class: "over-card", "data-testid": "game-over" },
      el("p", { class: "over-kicker" }, heading),
      el("h2", {}, title),
      el("p", {}, text.reasons[outcome.reason]),
      el(
        "div",
        { class: "over-actions" },
        button(text.again, "primary", () => startGame()),
        button(text.changeSetup, "ghost", () => showSetup()),
      ),
    ),
  );
}

function button(label: string, kind: string, onClick: () => void, props: Record<string, string> = {}): HTMLButtonElement {
  const node = el("button", { type: "button", class: kind, ...props }, label);
  node.addEventListener("click", onClick);
  return node;
}

function renderPanel(): void {
  const panel = document.querySelector("#panel");
  if (!panel) return;
  const text = L();
  panel.replaceChildren();
  if (rulesOpen) panel.append(rulesPanel(text));
  else if (phase === "setup") panel.append(setupPanel(text));
  else panel.append(playPanel(text));
  const list = panel.querySelector(".history");
  if (list) list.scrollTop = list.scrollHeight;
}

function setupPanel(text: Copy): HTMLElement {
  const ready = engineState === "ready" && !!rules;
  return el(
    "div",
    { class: "card" },
    el(
      "div",
      { class: "toolbar" },
      el("p", { class: "card-kicker" }, text.preview),
      button(text.flip, "ghost", () => {
        settings.flipped = !settings.flipped;
        saveSettings();
        render();
      }, { "data-testid": "flip" }),
    ),
    field(
      text.playAs,
      el(
        "div",
        { class: "choice" },
        sideButton("cho", text.cho, text.choHint),
        sideButton("han", text.han, text.hanHint),
      ),
    ),
    field(text.choSetup, setupGrid("cho")),
    field(text.hanSetup, setupGrid("han")),
    levelField(text),
    thinkField(text),
    engineState === "error" ? el("p", { class: "warn" }, engineError || text.engineError) : null,
    button(ready ? text.start : text.preparing, "primary wide", () => startGame(), {
      "data-testid": "start-button",
      ...(ready ? {} : { disabled: "true" }),
    }),
    el("p", { class: "engine-note", "data-bind": "engine-badge" }, text.loading),
  );
}

function playPanel(text: Copy): HTMLElement {
  return el(
    "div",
    { class: "card" },
    el(
      "div",
      { class: "toolbar" },
      button(text.undo, "ghost", () => undo(), { "data-testid": "undo" }),
      button(text.pass, "ghost", () => {
        const move = passUci();
        if (move) humanPlay(move);
      }, { "data-testid": "pass" }),
      button(text.flip, "ghost", () => {
        settings.flipped = !settings.flipped;
        saveSettings();
        render();
      }, { "data-testid": "flip" }),
    ),
    levelField(text),
    thinkField(text),
    el(
      "div",
      { class: "toolbar" },
      button(text.newGame, "ghost", () => showSetup(), { "data-testid": "new-game" }),
    ),
    el("h2", { class: "hist-title" }, text.history),
    history.length
      ? el(
          "ol",
          { class: "history", "data-testid": "history" },
          ...history.map((move, index) => {
            const number = Math.floor(index / 2) + 1;
            const mark = index % 2 === 0 ? `${number}.` : `${number}…`;
            return el("li", {}, el("span", { class: "mn" }, mark), move.text);
          }),
        )
      : el("p", { class: "empty", "data-testid": "history" }, text.historyEmpty),
    el("p", { class: "engine-note", "data-bind": "engine-badge" }, "Fairy-Stockfish"),
  );
}

function field(label: string, body: HTMLElement): HTMLElement {
  return el("div", { class: "field" }, el("span", {}, label), body);
}

function sideButton(side: Side, name: string, hint: string): HTMLButtonElement {
  const node = el(
    "button",
    {
      type: "button",
      class: `side ${side}`,
      "aria-pressed": settings.human === side ? "true" : "false",
      "data-testid": `side-${side}`,
    },
    el("strong", {}, name),
    el("small", {}, hint),
  );
  node.addEventListener("click", () => {
    settings.human = side;
    settings.flipped = side === "han";
    saveSettings();
    freshPieces(parsePieces(currentFen()));
    render();
  });
  return node;
}

function setupGrid(side: Side): HTMLElement {
  const current = side === "cho" ? settings.choSetup : settings.hanSetup;
  return el(
    "div",
    { class: "setups" },
    ...SETUP_IDS.map((id) => {
      const node = el(
        "button",
        {
          type: "button",
          class: "chip",
          "aria-pressed": current === id ? "true" : "false",
        },
        L().setups[id],
      );
      node.addEventListener("click", () => {
        if (side === "cho") settings.choSetup = id;
        else settings.hanSetup = id;
        saveSettings();
        freshPieces(parsePieces(currentFen()));
        render();
      });
      return node;
    }),
  );
}

function levelField(text: Copy): HTMLElement {
  const range = el("input", {
    type: "range",
    min: "1",
    max: "8",
    step: "1",
    value: String(settings.level),
    "data-testid": "level",
    "aria-label": text.level,
  });
  range.addEventListener("input", () => {
    settings.level = clampLevel(Number(range.value));
    saveSettings();
    renderLive();
  });
  return el(
    "div",
    { class: "field" },
    el("span", {}, text.level),
    el("strong", { "data-bind": "level-name" }, text.levels[settings.level - 1]),
    range,
    el("small", { "data-bind": "level-blurb" }, text.blurbs[settings.level - 1]),
  );
}

function thinkField(text: Copy): HTMLElement {
  return el(
    "div",
    { class: "field" },
    el("span", {}, text.think),
    el(
      "div",
      { class: "setups" },
      ...THINK_CHOICES.map((ms) => {
        const node = el(
          "button",
          {
            type: "button",
            class: "chip",
            "data-think": String(ms),
            "aria-pressed": settings.thinkMs === ms ? "true" : "false",
          },
          secondsLabel(settings.lang, ms),
        );
        node.addEventListener("click", () => {
          settings.thinkMs = ms;
          saveSettings();
          renderLive();
        });
        return node;
      }),
    ),
  );
}

function render(): void {
  const sig = signature();
  if (sig !== lastSig) {
    lastSig = sig;
    overlayKey = "\0";
    renderPanel();
  }
  renderLive();
  renderBoard();
  renderOverlay();
}

function onSquare(name: string): void {
  if (!rules || phase !== "play" || outcome || thinking || rules.turn() !== settings.human) return;
  const square = parseSquare(name);
  if (!square) return;
  const piece = pieceAt(rules.fen(), square.file, square.rank);
  if (selected) {
    const uci = `${selected}${name}`;
    if (rules.isChaseForbidden(uci)) {
      chaseNotice = true;
      board.reject();
      renderLive();
      return;
    }
    if (rules.isLegal(uci) && !isPass(uci)) {
      humanPlay(uci);
      return;
    }
    if (piece && piece.color === settings.human) {
      selected = selected === name ? null : name;
      render();
      return;
    }
    board.reject();
    return;
  }
  if (piece && piece.color === settings.human) {
    selected = name;
    render();
  }
}

function humanPlay(uci: string): boolean {
  if (!rules || phase !== "play" || outcome || thinking) return false;
  if (rules.turn() !== settings.human || !rules.isLegal(uci)) return false;
  const before = rules.fen();
  if (!rules.push(uci)) return false;
  commitMove(uci, before);
  return true;
}

function commitMove(uci: string, before: string): void {
  history.push({ uci, text: notate(before, uci, L().passWord) });
  syncMove(uci);
  selected = null;
  outcome = rules ? rules.outcome(isPass) : null;
  chaseNotice = false;
  announceMove(uci, before);
  thinking = false;
  render();
  if (!outcome) void maybeAi();
}

async function maybeAi(): Promise<void> {
  if (!rules || !engine?.ready || phase !== "play" || outcome) return;
  if (rules.turn() === settings.human) return;
  const my = epoch;
  const fen = rules.fen();
  thinking = true;
  render();
  let move: string | null = null;
  try {
    await engine.useVariant(rules.variant());
    move = await engine.go(fen, settings.level, settings.thinkMs, rules.legal());
  } catch {
    move = null;
  }
  if (my !== epoch || !rules) return;
  thinking = false;
  if (!move || rules.fen() !== fen || !rules.isLegal(move)) {
    move = rules.legal()[0] ?? null;
  }
  if (!move || rules.fen() !== fen) {
    render();
    return;
  }
  const before = rules.fen();
  if (!rules.push(move)) {
    render();
    return;
  }
  commitMove(move, before);
}

function undo(): void {
  if (!rules || phase !== "play" || history.length === 0) return;
  epoch += 1;
  engine?.invalidate();
  thinking = false;
  const steps = rules.turn() === settings.human && history.length >= 2 ? 2 : 1;
  history = history.slice(0, -steps);
  rules.undo(steps);
  outcome = rules.outcome(isPass);
  selected = null;
  chaseNotice = false;
  freshPieces(parsePieces(rules.fen()));
  render();
  if (!outcome) void maybeAi();
}

function showSetup(): void {
  epoch += 1;
  engine?.invalidate();
  thinking = false;
  chaseNotice = false;
  outcome = null;
  selected = null;
  phase = "setup";
  history = [];
  freshPieces(parsePieces(startingFen(settings.choSetup, settings.hanSetup)));
  render();
}

function applyRules(): void {
  activeRules = { ...settings.rules };
  rules?.configure(activeRules);
}

function startGame(): void {
  if (!rules || engineState !== "ready") return;
  epoch += 1;
  engine?.invalidate();
  applyRules();
  rules.reset(startingFen(settings.choSetup, settings.hanSetup));
  history = [];
  outcome = null;
  selected = null;
  thinking = false;
  chaseNotice = false;
  phase = "play";
  if (engine) engine.lastInfo = null;
  freshPieces(parsePieces(rules.fen()));
  saveSettings();
  render();
  void maybeAi();
}

function loadFen(fen: string): boolean {
  if (!rules) return false;
  try {
    rules.reset(fen);
  } catch {
    return false;
  }
  epoch += 1;
  engine?.invalidate();
  history = [];
  outcome = rules.outcome(isPass);
  selected = null;
  thinking = false;
  chaseNotice = false;
  phase = "play";
  if (engine) engine.lastInfo = null;
  freshPieces(parsePieces(rules.fen()));
  render();
  if (!outcome) void maybeAi();
  return true;
}

function loadLine(fen: string, moves: string[]): boolean {
  if (!loadFen(fen) || !rules) return false;
  epoch += 1;
  engine?.invalidate();
  thinking = false;
  for (const move of moves) {
    if (!rules.isLegal(move) || !rules.push(move)) return false;
    history.push({ uci: move, text: move });
  }
  outcome = rules.outcome(isPass);
  freshPieces(parsePieces(rules.fen()));
  render();
  if (!outcome && rules.turn() !== settings.human) void maybeAi();
  return true;
}

function installApi(): void {
  window.__janggi = {
    snapshot: () => ({
      fen: rules?.fen() ?? "",
      legal: rules?.legal() ?? [],
      result: rules?.result() ?? "*",
      over: outcome,
      check: rules?.isCheck() ?? false,
      history: history.map((move) => move.uci),
      level: settings.level,
      phase,
      engine: engineState,
      nnue: engine?.nnue ?? "unknown",
      turn: rules?.turn() ?? "cho",
      human: settings.human,
    }),
    play: (uci: string) => humanPlay(uci),
    loadFen,
    loadLine,
    setLevel: (level: number) => {
      settings.level = clampLevel(level);
      saveSettings();
      render();
    },
  };
}

function buildShell(): void {
  const app = document.querySelector("#app");
  if (!app) return;
  app.replaceChildren(
    el(
      "div",
      { class: "page", "data-phase": "setup", "data-engine": "loading" },
      el(
        "header",
        { class: "top" },
        el(
          "div",
          { class: "brand" },
          el("p", { class: "mark" }, "長"),
          el("div", {}, el("h1", {}, L().title), el("p", { class: "subtitle" }, L().subtitle), el("p", { class: "dedication", "data-testid": "dedication" }, dedication[settings.lang])),
        ),
        el(
          "div",
          { class: "langs", role: "group", "aria-label": "language" },
          langButton("ko"),
          langButton("ja"),
          soundButton(),
          rulesButton(),
        ),
      ),
      el(
        "main",
        { class: "shell" },
        el(
          "section",
          { class: "stage" },
          el("div", { id: "board-root" }),
          el("p", { id: "status", "data-testid": "status", class: "status" }, ""),
          el(
            "div",
            { class: "meter", "data-testid": "eval", hidden: "hidden" },
            el("div", { "data-fill": "1" }),
            el("span", { "data-testid": "eval-text" }, ""),
          ),
          el("p", { id: "thinking", "data-testid": "thinking", class: "thinking" }, ""),
        ),
        el("aside", { id: "panel", class: "panel" }),
      ),
      el("div", { id: "overlay", class: "overlay", hidden: "hidden" }),
    ),
  );
  const root = document.querySelector("#board-root");
  if (!root) return;
  board = new BoardView(root as HTMLElement, onSquare);
  freshPieces(parsePieces(currentFen()));
}

function rulesButton(): HTMLButtonElement {
  const node = el(
    "button",
    {
      type: "button",
      class: "lang",
      "data-testid": "rules-toggle",
      "aria-pressed": rulesOpen ? "true" : "false",
    },
    L().rules,
  );
  node.addEventListener("click", () => {
    rulesOpen = !rulesOpen;
    render();
  });
  return node;
}

function rulesPanel(text: Copy): HTMLElement {
  const rows: [keyof RuleFlags, string][] = [
    ["bikjang", text.ruleBikjang],
    ["perpetualCheck", text.rulePerpetual],
    ["repetition", text.ruleRepetition],
    ["chase", text.ruleChase],
  ];
  return el(
    "div",
    { class: "card", "data-testid": "rules-panel" },
    el("p", { class: "card-kicker" }, text.rules),
    ...rows.map(([key, label]) => {
      const on = settings.rules[key];
      const toggle = button(on ? text.ruleOn : text.ruleOff, "chip", () => {
        settings.rules = { ...settings.rules, [key]: !settings.rules[key] };
        saveSettings();
        render();
      }, { "data-testid": `rule-${key}`, "aria-pressed": on ? "true" : "false" });
      return el("div", { class: "rule-row" }, el("span", {}, label), toggle);
    }),
    el("p", { class: "engine-note", "data-testid": "rules-note" }, text.rulesNextGame),
    button(text.rules, "ghost", () => {
      rulesOpen = false;
      render();
    }),
  );
}

function soundButton(): HTMLButtonElement {
  const node = el(
    "button",
    {
      type: "button",
      class: "lang sound-toggle",
      "data-testid": "sound-toggle",
      "aria-pressed": settings.sound ? "true" : "false",
    },
    settings.sound ? L().soundOn : L().soundOff,
  );
  node.addEventListener("click", () => {
    unlockAudio();
    settings.sound = !settings.sound;
    setSoundEnabled(settings.sound);
    saveSettings();
    render();
    if (settings.sound) playBoardSound("move");
  });
  return node;
}

function langButton(lang: Lang): HTMLButtonElement {
  const node = el(
    "button",
    {
      type: "button",
      class: "lang",
      "data-testid": `lang-${lang}`,
      "aria-pressed": settings.lang === lang ? "true" : "false",
    },
    lang === "ko" ? "한국어" : "日本語",
  );
  node.addEventListener("click", () => {
    settings.lang = lang;
    saveSettings();
    document.querySelectorAll<HTMLButtonElement>(".lang").forEach((button) => {
      button.setAttribute("aria-pressed", button.dataset.testid === `lang-${lang}` ? "true" : "false");
    });
    render();
  });
  return node;
}

async function waitIsolated(): Promise<boolean> {
  if (window.crossOriginIsolated) {
    sessionStorage.removeItem("janggi-iso-retry");
    return true;
  }
  if (navigator.serviceWorker) {
    await Promise.race([
      navigator.serviceWorker.ready.catch(() => undefined),
      new Promise((resolve) => window.setTimeout(resolve, 2500)),
    ]);
  } else {
    await new Promise((resolve) => window.setTimeout(resolve, 400));
  }
  if (window.crossOriginIsolated) {
    sessionStorage.removeItem("janggi-iso-retry");
    return true;
  }
  if (!sessionStorage.getItem("janggi-iso-retry")) {
    sessionStorage.setItem("janggi-iso-retry", "1");
    location.reload();
    await new Promise(() => undefined);
  }
  return false;
}

async function boot(): Promise<void> {
  setSoundEnabled(settings.sound);
  installAudioUnlock();
  window.__janggiAudio = audioDebug;
  buildShell();
  render();
  const isolated = await waitIsolated();
  if (!isolated) {
    engineState = "error";
    engineError = L().isolation;
    render();
    installApi();
    return;
  }
  try {
    rules = await Rules.create();
    freshPieces(parsePieces(currentFen()));
    render();
    const hash = window.matchMedia("(max-width: 800px)").matches ? 16 : 32;
    engine = await EngineClient.create(() => render());
    await engine.boot(hash);
    applyRules();
    engineState = "ready";
  } catch (error) {
    engineState = "error";
    engineError = error instanceof Error ? error.message : String(error);
  }
  installApi();
  render();
}

void boot();

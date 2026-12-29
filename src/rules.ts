import { chaseCount, classifyChase, positionKey, repeatsPosition, type ChasePly } from "./chase.ts";
import { startingFen, type SetupId, type Side } from "./fen";
import { DEFAULT_RULES, perpetualCheckResult, variantName, type RuleFlags } from "./ruleflags.ts";

interface FBoard {
  delete(): void;
  legalMoves(): string;
  push(uci: string): boolean;
  fen(): string;
  turn(): boolean;
  isGameOver(): boolean;
  result(claimDraw?: boolean): string;
  isCheck(): boolean;
  isBikjang(): boolean;
  isCapture(uci: string): boolean;
  isInsufficientMaterial(): boolean;
}

interface FFish {
  Board: new (variant: string, fen?: string) => FBoard;
  loadVariantConfig(config: string): void;
}


let loading: Promise<FFish> | null = null;

function asset(path: string): string {
  return new URL(path, document.baseURI).href;
}

function loadFfish(): Promise<FFish> {
  if (!loading) {
    loading = (async () => {
      const mod = (await import(/* @vite-ignore */ asset("rules/ffish.js"))) as {
        default: (options: { wasmBinary: Uint8Array }) => Promise<FFish>;
      };
      const wasm = await fetch(asset("rules/ffish.wasm")).then((response) => {
        if (!response.ok) throw new Error("ffish.wasm HTTP " + response.status);
        return response.arrayBuffer();
      });
      const ffish = await mod.default({ wasmBinary: new Uint8Array(wasm) });
      const config = await fetch(asset("variants.ini")).then((response) => {
        if (!response.ok) throw new Error("variants.ini HTTP " + response.status);
        return response.text();
      });
      ffish.loadVariantConfig(config);
      return ffish;
    })();
  }
  return loading;
}

export type OutcomeReason = "checkmate" | "stalemate" | "bikjang" | "pass" | "material" | "adjudication" | "chase";

export interface Outcome {
  result: "1-0" | "0-1" | "1/2-1/2";
  reason: OutcomeReason;
}

export class Rules {
  private ffish!: FFish;
  private board: FBoard | null = null;
  initial = "";
  moves: string[] = [];
  private plies: ChasePly[] = [];
  private keys: string[] = [];
  private flags: RuleFlags = { ...DEFAULT_RULES };

  configure(flags: RuleFlags): void {
    this.flags = { ...flags };
  }

  variant(): string {
    return variantName(this.flags);
  }

  static async create(): Promise<Rules> {
    const rules = new Rules();
    rules.ffish = await loadFfish();
    rules.reset(startingFen("mssm", "mssm"));
    return rules;
  }

  reset(fen: string): void {
    let next: FBoard;
    try {
      next = new this.ffish.Board(this.variant(), fen);
    } catch {
      throw new Error("Invalid Janggi FEN");
    }
    if (next.fen().split(" ")[0] !== fen.split(" ")[0]) {
      next.delete();
      throw new Error("Invalid Janggi FEN");
    }
    this.board?.delete();
    this.board = next;
    this.initial = next.fen();
    this.moves = [];
    this.plies = [];
    this.keys = [positionKey(next.fen())];
  }

  private rebuild(): void {
    const fen = this.initial;
    const moves = this.moves;
    this.board?.delete();
    this.board = new this.ffish.Board(this.variant(), fen);
    this.plies = [];
    this.keys = [positionKey(this.board.fen())];
    for (const move of moves) {
      const before = this.board.fen();
      const side = this.board.turn() ? "cho" : "han";
      const capture = this.board.isCapture(move);
      if (!this.board.push(move)) throw new Error("Could not replay " + move);
      const chase = classifyChase(before, move);
      this.plies.push({ side, chase: chase.chase, check: this.board.isCheck(), capture });
      this.keys.push(positionKey(this.board.fen()));
    }
  }

  private b(): FBoard {
    if (!this.board) throw new Error("Board is not ready");
    return this.board;
  }

  fen(): string {
    return this.b().fen();
  }

  turn(): Side {
    return this.b().turn() ? "cho" : "han";
  }

  rawLegal(): string[] {
    return this.b().legalMoves().split(" ").filter(Boolean);
  }

  legal(): string[] {
    const moves = this.rawLegal();
    if (!this.flags.chase || chaseCount(this.plies, this.turn()) < 3) return moves;
    return moves.filter((uci) => !classifyChase(this.fen(), uci).chase);
  }

  isLegal(uci: string): boolean {
    return this.legal().includes(uci);
  }

  isChaseForbidden(uci: string): boolean {
    return this.rawLegal().includes(uci) && !this.legal().includes(uci);
  }

  isCheck(): boolean {
    return this.b().isCheck();
  }

  isBikjang(): boolean {
    return this.flags.bikjang && this.b().isBikjang();
  }

  insufficient(): boolean {
    return this.b().isInsufficientMaterial();
  }

  result(): string {
    const plain = this.b().result();
    if (plain !== "*") return plain;
    if (this.flags.repetition) {
      if (this.chaseRepetitionContinues()) return "*";
      return this.b().result(true);
    }
    if (this.flags.perpetualCheck) return perpetualCheckResult(this.plies, this.keys) ?? "*";
    return "*";
  }

  private chaseRepetitionContinues(): boolean {
    if (!this.flags.chase) return false;
    if (repeatsPosition(this.keys) < 3) return false;
    const first = this.keys.indexOf(this.keys.at(-1) ?? "");
    if (this.plies.slice(Math.max(0, first)).some((ply) => ply.check)) return false;
    const cho = chaseCount(this.plies, "cho");
    const han = chaseCount(this.plies, "han");
    return (cho > 0) !== (han > 0);
  }

  push(uci: string): boolean {
    if (!this.isLegal(uci)) return false;
    const before = this.fen();
    const side = this.turn();
    const capture = this.b().isCapture(uci);
    if (!this.b().push(uci)) return false;
    const chase = classifyChase(before, uci);
    this.moves.push(uci);
    this.plies.push({ side, chase: chase.chase, check: this.isCheck(), capture });
    this.keys.push(positionKey(this.fen()));
    return true;
  }

  undo(count: number): void {
    this.moves = this.moves.slice(0, Math.max(0, this.moves.length - count));
    this.rebuild();
  }

  outcome(pass: (uci: string) => boolean): Outcome | null {
    if (this.flags.chase && this.legal().length === 0 && this.rawLegal().length > 0) {
      return { result: this.turn() === "cho" ? "0-1" : "1-0", reason: "chase" };
    }
    const result = this.result();
    if (result !== "1-0" && result !== "0-1" && result !== "1/2-1/2") return null;
    const legal = this.legal();
    const noMoves = legal.length === 0;
    let reason: OutcomeReason = "adjudication";
    if (noMoves && this.isCheck()) reason = "checkmate";
    else if (noMoves) reason = "stalemate";
    else if (this.insufficient()) reason = "material";
    else if (this.moves.length >= 2 && pass(this.moves.at(-1)!) && pass(this.moves.at(-2)!)) reason = "pass";
    else if (this.isBikjang()) reason = "bikjang";
    return { result, reason };
  }
}

export function previewFen(cho: SetupId, han: SetupId): string {
  return startingFen(cho, han);
}

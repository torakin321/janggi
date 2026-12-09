import { startingFen, type SetupId, type Side } from "./fen";

interface FBoard {
  delete(): void;
  legalMoves(): string;
  push(uci: string): boolean;
  fen(): string;
  turn(): boolean;
  isGameOver(): boolean;
  result(): string;
  isCheck(): boolean;
  isBikjang(): boolean;
  isCapture(uci: string): boolean;
  isInsufficientMaterial(): boolean;
}

interface FFish {
  Board: new (variant: string, fen?: string) => FBoard;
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
      return mod.default({ wasmBinary: new Uint8Array(wasm) });
    })();
  }
  return loading;
}

export type OutcomeReason = "checkmate" | "stalemate" | "bikjang" | "pass" | "material" | "adjudication";

export interface Outcome {
  result: "1-0" | "0-1" | "1/2-1/2";
  reason: OutcomeReason;
}

export class Rules {
  private ffish!: FFish;
  private board: FBoard | null = null;
  initial = "";
  moves: string[] = [];

  static async create(): Promise<Rules> {
    const rules = new Rules();
    rules.ffish = await loadFfish();
    rules.reset(startingFen("mssm", "mssm"));
    return rules;
  }

  reset(fen: string): void {
    let next: FBoard;
    try {
      next = new this.ffish.Board("janggi", fen);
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
  }

  private rebuild(): void {
    const fen = this.initial;
    const moves = this.moves;
    this.board?.delete();
    this.board = new this.ffish.Board("janggi", fen);
    for (const move of moves) {
      if (!this.board.push(move)) throw new Error("Could not replay " + move);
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

  legal(): string[] {
    return this.b().legalMoves().split(" ").filter(Boolean);
  }

  isLegal(uci: string): boolean {
    return this.legal().includes(uci);
  }

  isCheck(): boolean {
    return this.b().isCheck();
  }

  isBikjang(): boolean {
    return this.b().isBikjang();
  }

  insufficient(): boolean {
    return this.b().isInsufficientMaterial();
  }

  result(): string {
    return this.b().result();
  }

  push(uci: string): boolean {
    if (!this.isLegal(uci)) return false;
    if (!this.b().push(uci)) return false;
    this.moves.push(uci);
    return true;
  }

  undo(count: number): void {
    this.moves = this.moves.slice(0, Math.max(0, this.moves.length - count));
    this.rebuild();
  }

  outcome(pass: (uci: string) => boolean): Outcome | null {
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

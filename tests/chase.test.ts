import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import Module from "../node_modules/ffish-es6/ffish.js";
import { chaseCount, classifyChase, positionKey, repeatsPosition, type ChasePly } from "../src/chase.ts";

const wasm = readFileSync(new URL("../node_modules/ffish-es6/ffish.wasm", import.meta.url));
const ffish = await Module({ wasmBinary: wasm });

interface Board {
  delete(): void;
  legalMoves(): string;
  push(uci: string): boolean;
  fen(): string;
  turn(): boolean;
  isCheck(): boolean;
  isBikjang(): boolean;
  isCapture(uci: string): boolean;
  result(claimDraw?: boolean): string;
}

const CHASE_START = "5k3/9/2n6/9/9/1R7/9/9/9/4K4 w - - 0 1";
const CHASE_CYCLE = ["b5c5", "c8b6", "c5b5", "b6c8"];

function replay(fen: string, moves: string[]) {
  const board: Board = new ffish.Board("janggi", fen);
  const plies: ChasePly[] = [];
  const keys = [positionKey(board.fen())];
  for (const move of moves) {
    const before = board.fen();
    const side = board.turn() ? "cho" : "han";
    const capture = board.isCapture(move);
    assert.equal(board.push(move), true, move);
    const chase = classifyChase(before, move);
    plies.push({ side, chase: chase.chase, check: board.isCheck(), capture });
    keys.push(positionKey(board.fen()));
  }
  return { board, plies, keys };
}

function allowed(board: Board, plies: ChasePly[]): string[] {
  const moves = board.legalMoves().split(" ").filter(Boolean);
  if (chaseCount(plies, board.turn() ? "cho" : "han") < 3) return moves;
  return moves.filter((move) => !classifyChase(board.fen(), move).chase);
}

test("one-sided chase is legal three times and the fourth chase is forbidden", () => {
  const played: string[] = [];
  for (const chaseMove of ["b5c5", "c5b5", "b5c5"]) {
    const before = replay(CHASE_START, played);
    assert.equal(classifyChase(before.board.fen(), chaseMove).chase, true, chaseMove);
    assert.ok(allowed(before.board, before.plies).includes(chaseMove), `${chaseMove} allowed`);
    before.board.delete();
    played.push(chaseMove, chaseMove === "b5c5" ? "c8b6" : "b6c8");
  }

  const ready = replay(CHASE_START, played);
  assert.deepEqual(played, ["b5c5", "c8b6", "c5b5", "b6c8", "b5c5", "c8b6"]);
  assert.equal(chaseCount(ready.plies, "cho"), 3);
  assert.equal(classifyChase(ready.board.fen(), "c5b5").chase, true);
  assert.equal(allowed(ready.board, ready.plies).includes("c5b5"), false);
  assert.ok(allowed(ready.board, ready.plies).includes("c5a5"));
  ready.board.delete();

  const repeated = replay(CHASE_START, ["b5c5", "c8b6", "c5b5", "b6c8", "b5c5", "c8b6", "c5b5", "b6c8"]);
  assert.equal(repeatsPosition(repeated.keys), 3);
  assert.equal(repeated.board.result(true), "1-0");
  assert.equal(chaseCount(repeated.plies, "cho"), 4);
  repeated.board.delete();
});

test("neutral repetition is still a claimed Janggi score", () => {
  const game = replay("3k5/9/9/9/9/9/9/9/R8/4K4 w - - 0 1", [
    "a2b2",
    "d10d9",
    "b2a2",
    "d9d10",
    "a2b2",
    "d10d9",
    "b2a2",
    "d9d10",
  ]);
  assert.equal(repeatsPosition(game.keys), 3);
  assert.equal(chaseCount(game.plies, "cho"), 0);
  assert.equal(game.board.result(), "*");
  assert.notEqual(game.board.result(true), "*");
  game.board.delete();
});

test("perpetual check still loses for the checking side, and bikjang stays on", () => {
  const moves: string[] = [];
  const cycle = ["d8e8", "e10f10", "e8d8", "f10e10"];
  let claimed = "*";
  for (let n = 0; n < 6 && claimed === "*"; n += 1) {
    moves.push(...cycle);
    const game = replay("4k4/9/3R5/9/9/9/9/9/9/3K5 w - - 0 1", moves);
    claimed = game.board.result(true);
    game.board.delete();
  }
  assert.equal(claimed, "0-1");

  const faced: Board = new ffish.Board("janggi", "4k4/9/9/9/9/9/9/9/9/R3K4 w - - 0 1");
  assert.equal(faced.isBikjang(), true);
  assert.equal(faced.legalMoves().split(" ").includes("e1e2"), false);
  faced.delete();
});

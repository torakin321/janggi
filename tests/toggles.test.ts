import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import Module from "../node_modules/ffish-es6/ffish.js";
import { chaseCount, classifyChase, positionKey, type ChasePly } from "../src/chase.ts";
import { chaseBlocksMove, perpetualCheckResult, variantName, type RuleFlags } from "../src/ruleflags.ts";

const wasm = readFileSync(new URL("../node_modules/ffish-es6/ffish.wasm", import.meta.url));
const ffish = await Module({ wasmBinary: wasm });
ffish.loadVariantConfig(readFileSync(new URL("../public/variants.ini", import.meta.url), "utf8"));

interface Board {
  delete(): void;
  legalMoves(): string;
  push(uci: string): boolean;
  fen(): string;
  turn(): boolean;
  isCheck(): boolean;
  isBikjang(): boolean;
  isCapture(uci: string): boolean;
  isGameOver(): boolean;
  result(claimDraw?: boolean): string;
}

const ON: RuleFlags = { bikjang: true, perpetualCheck: true, repetition: true, chase: true };
const OFF: RuleFlags = { bikjang: false, perpetualCheck: false, repetition: false, chase: false };

function board(flags: RuleFlags, fen: string): Board {
  return new ffish.Board(variantName(flags), fen);
}

function replay(flags: RuleFlags, fen: string, moves: string[]) {
  const game = board(flags, fen);
  const plies: ChasePly[] = [];
  const keys = [positionKey(game.fen())];
  for (const move of moves) {
    const before = game.fen();
    const side = game.turn() ? "cho" : "han";
    const capture = game.isCapture(move);
    assert.equal(game.push(move), true, `${variantName(flags)} ${move}`);
    plies.push({ side, chase: classifyChase(before, move).chase, check: game.isCheck(), capture });
    keys.push(positionKey(game.fen()));
  }
  return { game, plies, keys };
}

test("bikjang on restores facing restrictions and bikjang off leaves an ordinary position", () => {
  const fen = "4k4/9/9/9/9/9/9/9/R8/4K4 w - - 0 1";
  const on = board({ ...OFF, bikjang: true }, fen);
  assert.equal(on.isBikjang(), true);
  assert.equal(on.legalMoves().split(" ").includes("e1e2"), false);
  assert.equal(on.push("e1e1"), true);
  assert.notEqual(on.result(), "*");
  on.delete();

  const off = board(OFF, fen);
  assert.equal(off.isBikjang(), false);
  assert.equal(off.legalMoves().split(" ").includes("e1e2"), true);
  assert.equal(off.push("e1e1"), true);
  assert.equal(off.isGameOver(), false);
  assert.equal(off.result(), "*");
  off.delete();
});

test("perpetual check on loses for the checker and off falls through to repetition scoring", () => {
  const fen = "4k4/9/3R5/9/9/9/9/9/9/3K5 w - - 0 1";
  const cycle = ["d8e8", "e10f10", "e8d8", "f10e10"];
  const moves: string[] = [];
  let onClaim = "*";
  let offClaim = "*";
  for (let n = 0; n < 6 && (onClaim === "*" || offClaim === "*"); n += 1) {
    moves.push(...cycle);
    if (onClaim === "*") {
      const game = replay({ ...OFF, perpetualCheck: true, repetition: true }, fen, moves);
      onClaim = game.game.result(true);
      game.game.delete();
    }
    if (offClaim === "*") {
      const game = replay({ ...OFF, repetition: true }, fen, moves);
      offClaim = game.game.result(true);
      game.game.delete();
    }
  }
  assert.equal(onClaim, "0-1");
  assert.equal(offClaim, "1-0");
});

test("perpetual check still ends a repeated check when three-fold scoring is off", () => {
  const fen = "4k4/9/3R5/9/9/9/9/9/9/3K5 w - - 0 1";
  const cycle = ["d8e8", "e10f10", "e8d8", "f10e10"];
  const moves: string[] = [];
  let result: string | null = null;
  for (let n = 0; n < 6 && !result; n += 1) {
    moves.push(...cycle);
    const game = replay({ ...OFF, perpetualCheck: true }, fen, moves);
    assert.equal(game.game.result(true), "*");
    result = perpetualCheckResult(game.plies, game.keys);
    game.game.delete();
  }
  assert.equal(result, "0-1");
});

test("three-fold repetition on scores the position and off lets the game continue", () => {
  const fen = "3k5/9/9/9/9/9/9/9/R8/4K4 w - - 0 1";
  const moves = ["a2b2", "d10d9", "b2a2", "d9d10", "a2b2", "d10d9", "b2a2", "d9d10"];
  const on = replay({ ...OFF, repetition: true }, fen, moves);
  assert.notEqual(on.game.result(true), "*");
  on.game.delete();

  const off = replay(OFF, fen, moves);
  assert.equal(off.game.result(), "*");
  assert.equal(off.game.result(true), "*");
  assert.equal(off.game.isGameOver(), false);
  off.game.delete();
});

test("chase prohibition on forbids the fourth chase and off allows it", () => {
  const fen = "5k3/9/2n6/9/9/1R7/9/9/9/4K4 w - - 0 1";
  const played = ["b5c5", "c8b6", "c5b5", "b6c8", "b5c5", "c8b6"];
  const game = replay(ON, fen, played);
  assert.equal(chaseCount(game.plies, "cho"), 3);
  assert.equal(classifyChase(game.game.fen(), "c5b5").chase, true);
  assert.equal(chaseBlocksMove(ON, game.plies, "cho"), true);
  assert.equal(chaseBlocksMove(OFF, game.plies, "cho"), false);
  assert.equal(game.game.legalMoves().split(" ").includes("c5b5"), true);
  game.game.delete();
});

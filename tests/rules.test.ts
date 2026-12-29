import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import Module from "../node_modules/ffish-es6/ffish.js";
import { isPass, parseUci, startingFen, type SetupId } from "../src/fen.ts";

const wasm = readFileSync(new URL("../node_modules/ffish-es6/ffish.wasm", import.meta.url));
const ffish = await Module({ wasmBinary: wasm });
ffish.loadVariantConfig(readFileSync(new URL("../public/variants.ini", import.meta.url), "utf8"));
const VARIANT = "janggi_b0p1f1";

interface Board {
  delete(): void;
  legalMoves(): string;
  push(uci: string): boolean;
  fen(): string;
  isCheck(): boolean;
  isBikjang(): boolean;
  isGameOver(): boolean;
  result(): string;
  isInsufficientMaterial(): boolean;
}

function board(fen?: string): Board {
  return fen ? new ffish.Board(VARIANT, fen) : new ffish.Board(VARIANT);
}

function moves(game: Board): string[] {
  return game.legalMoves().split(" ").filter(Boolean);
}

function has(game: Board, uci: string): boolean {
  return moves(game).includes(uci);
}

test("default setup matches Fairy-Stockfish", () => {
  const game = board();
  assert.equal(
    startingFen("mssm", "mssm"),
    "rnba1abnr/4k4/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/4K4/RNBA1ABNR w - - 0 1",
  );
  assert.equal(game.fen(), startingFen("mssm", "mssm"));
  game.delete();
});

test("every horse and elephant setup is a legal Janggi position", () => {
  const ids: SetupId[] = ["mssm", "smms", "msms", "smsm"];
  for (const cho of ids) {
    for (const han of ids) {
      const fen = startingFen(cho, han);
      assert.equal(ffish.validateFen(fen, VARIANT), 1, fen);
      const game = board(fen);
      assert.equal(game.isGameOver(), false);
      assert.ok(moves(game).some((move) => move.startsWith("b1") || move.startsWith("c1") || move.startsWith("h1")));
      game.delete();
    }
  }
  assert.equal(startingFen("msms", "msms").split("/")[0], "rbna1abnr");
  assert.equal(startingFen("msms", "msms").split("/")[9].split(" ")[0], "RNBA1ANBR");
});

test("pass is the general staying put and is illegal in check", () => {
  const game = board();
  const opening = moves(game);
  assert.ok(opening.includes("e2e2"));
  assert.equal(isPass("e2e2"), true);
  assert.equal(parseUci("a9a10")?.to.rank, 10);
  assert.equal(game.push("e2e2"), true);
  assert.ok(moves(game).includes("e9e9"));
  game.delete();

  const checked = board("4k4/9/9/9/9/9/9/4r4/9/4K4 w - - 0 1");
  assert.equal(checked.isCheck(), true);
  assert.equal(moves(checked).includes("e1e1"), false);
  assert.equal(moves(checked).includes("a1a2"), false);
  checked.delete();
});

test("cannons cannot use or capture cannons, and need one screen", () => {
  const screen = board("4k4/9/9/9/9/9/9/1n7/1C7/3K5 w - - 0 1");
  assert.ok(has(screen, "b2b4"));
  assert.equal(has(screen, "b2b3"), false);
  screen.delete();

  const cannonScreen = board("4k4/9/9/9/9/9/9/1c7/1C7/3K5 w - - 0 1");
  assert.equal(moves(cannonScreen).some((move) => move.startsWith("b2")), false);
  cannonScreen.delete();

  const captureCannon = board("4k4/9/1c7/9/9/9/1n7/9/1C7/3K5 w - - 0 1");
  assert.equal(has(captureCannon, "b2b8"), false);
  assert.ok(has(captureCannon, "b2b5") || has(captureCannon, "b2b6") || has(captureCannon, "b2b7"));
  captureCannon.delete();

  const captureHorse = board("4k4/9/1n7/9/9/9/9/1P7/1C7/3K5 w - - 0 1");
  assert.ok(has(captureHorse, "b2b8"));
  captureHorse.delete();

  const diagonal = board("4k4/9/9/9/9/9/9/9/4N4/3C1K3 w - - 0 1");
  assert.ok(has(diagonal, "d1f3"));
  diagonal.delete();
  const noScreen = board("4k4/9/9/9/9/9/9/9/9/3C1K3 w - - 0 1");
  assert.equal(has(noScreen, "d1f3"), false);
  noScreen.delete();
  const cannonDiagonal = board("4k4/9/9/9/9/9/9/9/4c4/3C1K3 w - - 0 1");
  assert.equal(has(cannonDiagonal, "d1f3"), false);
  cannonDiagonal.delete();
});

test("the elephant is the long lame leap and the horse is blocked by the adjacent square", () => {
  const elephant = board("3k5/9/9/9/9/9/9/9/9/2B2K3 w - - 0 1");
  assert.ok(has(elephant, "c1e4"));
  assert.ok(has(elephant, "c1a4"));
  assert.equal(has(elephant, "c1a3"), false);
  assert.equal(has(elephant, "c1e3"), false);
  elephant.delete();

  const blocked = board("3k5/9/9/9/9/9/9/9/2P6/2B2K3 w - - 0 1");
  assert.equal(has(blocked, "c1e4"), false);
  assert.equal(has(blocked, "c1a4"), false);
  blocked.delete();

  const horse = board("3k5/9/9/9/9/9/9/9/9/1N3K3 w - - 0 1");
  assert.ok(has(horse, "b1a3"));
  assert.ok(has(horse, "b1c3"));
  assert.ok(has(horse, "b1d2"));
  horse.delete();

  const horseBlocked = board("3k5/9/9/9/9/9/9/9/1P7/1N3K3 w - - 0 1");
  assert.equal(has(horseBlocked, "b1a3"), false);
  assert.equal(has(horseBlocked, "b1c3"), false);
  assert.ok(has(horseBlocked, "b1d2"));
  horseBlocked.delete();
});

test("palace confines the general and guard, and a soldier steps forward inside it", () => {
  const king = board("3k5/9/9/9/9/9/9/9/9/4K4 w - - 0 1");
  for (const move of ["e1d1", "e1f1", "e1e2", "e1e1"]) assert.ok(has(king, move), move);
  assert.equal(has(king, "e1d2"), false);
  assert.equal(has(king, "e1e4"), false);
  assert.equal(has(king, "e1c1"), false);
  const center = board("3k5/9/9/9/9/9/9/9/4K4/9 w - - 0 1");
  for (const move of ["e2d1", "e2f1", "e2d3", "e2f3", "e2e1", "e2e3"]) assert.ok(has(center, move), move);
  assert.equal(has(center, "e2c2"), false);
  center.delete();
  king.delete();

  const guard = board("3k5/9/9/9/9/9/9/9/9/3A1K3 w - - 0 1");
  assert.ok(has(guard, "d1e2"));
  assert.ok(has(guard, "d1d2"));
  assert.equal(has(guard, "d1c1"), false);
  assert.equal(has(guard, "d1d3"), false);
  guard.delete();

  const soldier = board("4k4/9/3P5/9/9/9/9/9/9/5K3 w - - 0 1");
  assert.ok(has(soldier, "d8e9"), moves(soldier).join(" "));
  assert.ok(has(soldier, "d8d9"));
  assert.equal(has(soldier, "d8d7"), false);
  assert.equal(has(soldier, "d8c9"), false);
  soldier.delete();
});

test("facing generals are an ordinary position and a repeated pass is scored", () => {
  const faced = board("4k4/9/9/9/9/9/9/9/9/R3K4 w - - 0 1");
  assert.equal(faced.isBikjang(), false);
  assert.equal(faced.isGameOver(), false);
  assert.equal(faced.result(), "*");
  assert.ok(has(faced, "e1e2"));
  assert.ok(has(faced, "e1d1"));
  assert.equal(faced.push("e1e2"), true);
  assert.equal(faced.isGameOver(), false);
  faced.delete();

  const game = board();
  assert.equal(game.push("e2e2"), true);
  assert.equal(game.push("e9e9"), true);
  assert.notEqual(game.result(), "*");
  game.delete();
});

test("a constructed chariot mate ends the game", () => {
  const fen = "4k4/R8/9/3N5/9/9/9/9/9/3K5 w - - 0 1";
  const game = board(fen);
  assert.equal(game.isGameOver(), false);
  assert.equal(game.push("a9a10"), true);
  assert.equal(game.isGameOver(), true);
  assert.equal(game.isCheck(), true);
  assert.equal(game.result(), "1-0");
  assert.equal(moves(game).length, 0);
  game.delete();
});

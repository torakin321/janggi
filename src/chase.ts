import { parsePieces, parseUci, type Piece, type PieceType, type Side } from "./fen.ts";

const VALUE: Record<PieceType, number> = { k: 0, a: 3, b: 3, n: 5, r: 13, c: 7, p: 2 };

interface Square {
  file: number;
  rank: number;
}

function onBoard(file: number, rank: number): boolean {
  return file >= 0 && file < 9 && rank >= 1 && rank <= 10;
}

function inPalace(file: number, rank: number): boolean {
  if (file < 3 || file > 5) return false;
  return (rank >= 1 && rank <= 3) || (rank >= 8 && rank <= 10);
}

function palaceStep(from: Square, to: Square): boolean {
  if (!inPalace(from.file, from.rank) || !inPalace(to.file, to.rank)) return false;
  const df = Math.abs(from.file - to.file);
  const dr = Math.abs(from.rank - to.rank);
  if (df + dr === 1) return true;
  if (df !== 1 || dr !== 1) return false;
  const center = (from.file === 4 && (from.rank === 2 || from.rank === 9)) || (to.file === 4 && (to.rank === 2 || to.rank === 9));
  return center;
}

function occupant(pieces: Piece[], file: number, rank: number): Piece | undefined {
  return pieces.find((piece) => piece.file === file && piece.rank === rank);
}

function clearLine(pieces: Piece[], from: Square, to: Square): boolean {
  const df = Math.sign(to.file - from.file);
  const dr = Math.sign(to.rank - from.rank);
  let file = from.file + df;
  let rank = from.rank + dr;
  while (file !== to.file || rank !== to.rank) {
    if (occupant(pieces, file, rank)) return false;
    file += df;
    rank += dr;
  }
  return true;
}

function screens(pieces: Piece[], from: Square, to: Square): Piece[] {
  const df = Math.sign(to.file - from.file);
  const dr = Math.sign(to.rank - from.rank);
  const found: Piece[] = [];
  let file = from.file + df;
  let rank = from.rank + dr;
  while (file !== to.file || rank !== to.rank) {
    const piece = occupant(pieces, file, rank);
    if (piece) found.push(piece);
    file += df;
    rank += dr;
  }
  return found;
}

function aligned(from: Square, to: Square): boolean {
  if (from.file === to.file || from.rank === to.rank) return true;
  if (!inPalace(from.file, from.rank) || !inPalace(to.file, to.rank)) return false;
  const df = to.file - from.file;
  const dr = to.rank - from.rank;
  if (Math.abs(df) !== Math.abs(dr)) return false;
  let file = from.file;
  let rank = from.rank;
  while (file !== to.file || rank !== to.rank) {
    file += Math.sign(df);
    rank += Math.sign(dr);
    if (!inPalace(file, rank)) return false;
  }
  return palaceStep(
    { file: from.file, rank: from.rank },
    { file: from.file + Math.sign(df), rank: from.rank + Math.sign(dr) },
  );
}

function horseOrElephant(piece: Piece, to: Square, pieces: Piece[], elephant: boolean): boolean {
  const steps: Square[] = [
    { file: 0, rank: 1 },
    { file: 0, rank: -1 },
    { file: 1, rank: 0 },
    { file: -1, rank: 0 },
  ];
  for (const step of steps) {
    const mid = { file: piece.file + step.file, rank: piece.rank + step.rank };
    if (!onBoard(mid.file, mid.rank) || occupant(pieces, mid.file, mid.rank)) continue;
    const turns = step.file === 0 ? [-1, 1] : [-1, 1];
    for (const turn of turns) {
      const first = elephant
        ? {
            file: mid.file + (step.file === 0 ? turn : step.file),
            rank: mid.rank + (step.rank === 0 ? turn : step.rank),
          }
        : {
            file: mid.file + (step.file === 0 ? turn : step.file),
            rank: mid.rank + (step.rank === 0 ? turn : step.rank),
          };
      if (!onBoard(first.file, first.rank)) continue;
      if (!elephant) {
        if (first.file === to.file && first.rank === to.rank) return true;
        continue;
      }
      if (occupant(pieces, first.file, first.rank)) continue;
      const second = {
        file: first.file + (step.file === 0 ? turn : step.file),
        rank: first.rank + (step.rank === 0 ? turn : step.rank),
      };
      if (second.file === to.file && second.rank === to.rank) return true;
    }
  }
  return false;
}

export function attacks(piece: Piece, to: Square, pieces: Piece[]): boolean {
  if (piece.file === to.file && piece.rank === to.rank) return false;
  const from = { file: piece.file, rank: piece.rank };
  if (piece.type === "k" || piece.type === "a") return palaceStep(from, to);
  if (piece.type === "p") {
    const forward = piece.color === "cho" ? 1 : -1;
    const df = to.file - piece.file;
    const dr = to.rank - piece.rank;
    if (dr === 0 && Math.abs(df) === 1) return true;
    if (df === 0 && dr === forward) return true;
    return palaceStep(from, to) && dr === forward && Math.abs(df) === 1;
  }
  if (piece.type === "n") return horseOrElephant(piece, to, pieces, false);
  if (piece.type === "b") return horseOrElephant(piece, to, pieces, true);
  if (piece.type === "r") return aligned(from, to) && clearLine(pieces, from, to);
  if (piece.type === "c") {
    if (!aligned(from, to)) return false;
    const jumped = screens(pieces, from, to);
    if (jumped.length !== 1 || jumped[0]?.type === "c") return false;
    const target = occupant(pieces, to.file, to.rank);
    return !target || target.type !== "c";
  }
  return false;
}

function sideAttacks(pieces: Piece[], side: Side, to: Square, ignore?: Piece): boolean {
  return pieces.some((piece) => piece.color === side && piece !== ignore && attacks(piece, to, pieces));
}

function applyMove(pieces: Piece[], uci: string): Piece[] | null {
  const move = parseUci(uci);
  if (!move) return null;
  const moving = occupant(pieces, move.from.file, move.from.rank);
  if (!moving) return null;
  return pieces
    .filter((piece) => !(piece.file === move.to.file && piece.rank === move.to.rank) && piece !== moving)
    .concat([{ ...moving, file: move.to.file, rank: move.to.rank }]);
}

function givesCheck(pieces: Piece[], mover: Side): boolean {
  const king = pieces.find((piece) => piece.color !== mover && piece.type === "k");
  if (!king) return false;
  return sideAttacks(pieces, mover, { file: king.file, rank: king.rank });
}

export interface ChaseInfo {
  chase: boolean;
  targets: string[];
}

export function classifyChase(beforeFen: string, uci: string): ChaseInfo {
  const move = parseUci(uci);
  if (!move || (move.from.file === move.to.file && move.from.rank === move.to.rank)) return { chase: false, targets: [] };
  const before = parsePieces(beforeFen);
  const moving = occupant(before, move.from.file, move.from.rank);
  const captured = occupant(before, move.to.file, move.to.rank);
  if (!moving || captured) return { chase: false, targets: [] };
  const after = applyMove(before, uci);
  if (!after || givesCheck(after, moving.color)) return { chase: false, targets: [] };

  const targets: string[] = [];
  for (const victim of after) {
    if (victim.color === moving.color || victim.type === "k") continue;
    const square = { file: victim.file, rank: victim.rank };
    if (!sideAttacks(after, moving.color, square)) continue;
    const attackedBefore = sideAttacks(before, moving.color, square);
    if (attackedBefore) continue;
    const attacker = after.find((piece) => piece.color === moving.color && attacks(piece, square, after));
    if (!attacker) continue;
    const defended = sideAttacks(after, victim.color, square, victim);
    const cheaper = VALUE[attacker.type] < VALUE[victim.type];
    if (!defended || cheaper) targets.push(`${victim.file},${victim.rank}`);
  }
  return { chase: targets.length > 0, targets };
}

export interface ChasePly {
  side: Side;
  chase: boolean;
  check: boolean;
  capture: boolean;
}

export function chaseCount(plies: ChasePly[], side: Side): number {
  let count = 0;
  for (let index = plies.length - 1; index >= 0; index -= 1) {
    const ply = plies[index];
    if (!ply) break;
    if (ply.capture || ply.check) break;
    if (ply.side === side) {
      if (!ply.chase) break;
      count += 1;
    } else if (ply.chase) {
      break;
    }
  }
  return count;
}

export function repeatsPosition(keys: string[]): number {
  const current = keys.at(-1);
  if (!current) return 0;
  return keys.filter((key) => key === current).length;
}

export function positionKey(fen: string): string {
  const [board, turn] = fen.split(" ");
  return `${board} ${turn ?? ""}`;
}

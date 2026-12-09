export type Side = "cho" | "han";
export type PieceType = "k" | "a" | "b" | "n" | "r" | "c" | "p";
export type SetupId = "mssm" | "smms" | "msms" | "smsm";

export const SETUP_IDS: SetupId[] = ["mssm", "smms", "msms", "smsm"];
export const FILES = "abcdefghi";

export interface Square {
  file: number;
  rank: number;
}

export interface Piece {
  color: Side;
  type: PieceType;
  file: number;
  rank: number;
}

const PIECES: Record<SetupId, [string, string, string, string]> = {
  mssm: ["n", "b", "b", "n"],
  smms: ["b", "n", "n", "b"],
  msms: ["n", "b", "n", "b"],
  smsm: ["b", "n", "b", "n"],
};

export const HANJA: Record<Side, Record<PieceType, string>> = {
  cho: { k: "楚", a: "士", b: "象", n: "馬", r: "車", c: "包", p: "卒" },
  han: { k: "漢", a: "士", b: "象", n: "馬", r: "車", c: "包", p: "兵" },
};

export function squareName(file: number, rank: number): string {
  return `${FILES[file]}${rank}`;
}

export function parseSquare(name: string): Square | null {
  const match = /^([a-i])(10|[1-9])$/.exec(name);
  if (!match) return null;
  return { file: FILES.indexOf(match[1]), rank: Number(match[2]) };
}

export function parseUci(uci: string): { from: Square; to: Square } | null {
  const match = /^([a-i])(10|[1-9])([a-i])(10|[1-9])$/.exec(uci);
  if (!match) return null;
  return {
    from: { file: FILES.indexOf(match[1]), rank: Number(match[2]) },
    to: { file: FILES.indexOf(match[3]), rank: Number(match[4]) },
  };
}

export function isPass(uci: string): boolean {
  const move = parseUci(uci);
  return !!move && move.from.file === move.to.file && move.from.rank === move.to.rank;
}

function backRank(setup: SetupId, side: Side): string {
  const [left, innerLeft, innerRight, right] = PIECES[setup];
  const order =
    side === "cho"
      ? ["r", left, innerLeft, "a", "1", "a", innerRight, right, "r"]
      : ["r", right, innerRight, "a", "1", "a", innerLeft, left, "r"];
  return order.map((piece) => (piece === "1" ? "1" : side === "cho" ? piece.toUpperCase() : piece)).join("");
}

export function startingFen(cho: SetupId, han: SetupId): string {
  return `${backRank(han, "han")}/4k4/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/4K4/${backRank(cho, "cho")} w - - 0 1`;
}

const TYPE_BY_LETTER: Record<string, PieceType> = {
  k: "k",
  a: "a",
  b: "b",
  e: "b",
  n: "n",
  r: "r",
  c: "c",
  p: "p",
};

export function parsePieces(fen: string): Piece[] {
  const rows = fen.split(" ")[0].split("/");
  const pieces: Piece[] = [];
  rows.forEach((row, index) => {
    const rank = 10 - index;
    let file = 0;
    for (const char of row) {
      if (char >= "1" && char <= "9") {
        file += Number(char);
        continue;
      }
      const type = TYPE_BY_LETTER[char.toLowerCase()];
      if (!type) {
        file += 1;
        continue;
      }
      pieces.push({
        color: char === char.toLowerCase() ? "han" : "cho",
        type,
        file,
        rank,
      });
      file += 1;
    }
  });
  return pieces;
}

export function pieceAt(fen: string, file: number, rank: number): Piece | null {
  return parsePieces(fen).find((piece) => piece.file === file && piece.rank === rank) ?? null;
}

export function notate(fen: string, uci: string, passLabel: string): string {
  if (isPass(uci)) return passLabel;
  const move = parseUci(uci);
  if (!move) return uci;
  const piece = pieceAt(fen, move.from.file, move.from.rank);
  const target = pieceAt(fen, move.to.file, move.to.rank);
  const mark = piece ? HANJA[piece.color][piece.type] : "";
  const arrow = target && piece && target.color !== piece.color ? "×" : "→";
  return `${mark} ${squareName(move.from.file, move.from.rank)}${arrow}${squareName(move.to.file, move.to.rank)}`;
}

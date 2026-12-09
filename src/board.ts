import { FILES, HANJA, type PieceType, type Side } from "./fen";

const PAD = 0.98;
const COLS = 8 + PAD * 2;
const ROWS = 9 + PAD * 2;
const SVG = "http://www.w3.org/2000/svg";

export interface BoardPiece {
  id: string;
  color: Side;
  type: PieceType;
  file: number;
  rank: number;
  selected: boolean;
  check: boolean;
  moved: boolean;
}

export interface BoardModel {
  flipped: boolean;
  pieces: BoardPiece[];
  last: { file: number; rank: number }[];
  targets: { file: number; rank: number; capture: boolean }[];
  interactive: boolean;
  label: string;
}

function display(file: number, rank: number, flipped: boolean): { x: number; y: number } {
  const shownFile = flipped ? 8 - file : file;
  const shownRank = flipped ? rank - 1 : 10 - rank;
  return { x: PAD + shownFile, y: PAD + shownRank };
}

function pctX(x: number): string {
  return `${(x / COLS) * 100}%`;
}

function pctY(y: number): string {
  return `${(y / ROWS) * 100}%`;
}

export class BoardView {
  private readonly frame: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly pieces: HTMLElement;
  private readonly hits: HTMLElement;
  private pieceNodes = new Map<string, HTMLElement>();
  private flipKey = "";
  private mounted = false;

  constructor(
    root: HTMLElement,
    private readonly onSquare: (square: string) => void,
  ) {
    this.frame = document.createElement("div");
    this.frame.className = "frame";
    this.frame.dataset.testid = "board";
    const board = document.createElement("div");
    board.className = "board no-anim";
    this.svg = document.createElementNS(SVG, "svg");
    this.svg.setAttribute("viewBox", `0 0 ${COLS} ${ROWS}`);
    this.svg.setAttribute("class", "board-svg");
    this.pieces = document.createElement("div");
    this.pieces.className = "pieces";
    this.hits = document.createElement("div");
    this.hits.className = "hits";
    this.hits.addEventListener("click", (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>("[data-square]");
      if (!target || target.hasAttribute("disabled")) return;
      this.onSquare(target.dataset.square || "");
    });
    board.style.aspectRatio = `${COLS} / ${ROWS}`;
    board.append(this.svg, this.pieces, this.hits);
    this.frame.append(board);
    root.replaceChildren(this.frame);
    requestAnimationFrame(() => board.classList.remove("no-anim"));
  }

  reject(): void {
    this.frame.classList.remove("reject");
    void this.frame.offsetWidth;
    this.frame.classList.add("reject");
  }

  update(model: BoardModel): void {
    const flipKey = model.flipped ? "1" : "0";
    if (!this.mounted || flipKey !== this.flipKey) {
      this.flipKey = flipKey;
      this.mounted = true;
      this.drawStatic(model.flipped);
      this.drawHits(model);
      const board = this.frame.querySelector(".board");
      board?.classList.add("no-anim");
      requestAnimationFrame(() => board?.classList.remove("no-anim"));
    } else {
      this.updateHits(model);
    }
    this.drawMarks(model);
    this.drawPieces(model);
    this.frame.setAttribute("aria-label", model.label);
  }

  private drawStatic(flipped: boolean): void {
    const lines: string[] = [];
    lines.push(`<rect class="wood" x="0.08" y="0.08" width="${COLS - 0.16}" height="${ROWS - 0.16}" rx="0.18"></rect>`);
    for (let file = 0; file < 9; file += 1) {
      const from = display(file, 1, flipped);
      const to = display(file, 10, flipped);
      lines.push(`<line class="grid" x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}"></line>`);
    }
    for (let rank = 1; rank <= 10; rank += 1) {
      const from = display(0, rank, flipped);
      const to = display(8, rank, flipped);
      lines.push(`<line class="grid" x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}"></line>`);
    }
    for (const [a, b, c] of palacePaths()) {
      const p1 = display(a[0], a[1], flipped);
      const p2 = display(b[0], b[1], flipped);
      const p3 = display(c[0], c[1], flipped);
      lines.push(`<polyline class="palace" points="${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}"></polyline>`);
    }
    for (const [file, rank] of campMarks()) {
      lines.push(cornerMark(display(file, rank, flipped)));
    }
    for (let file = 0; file < 9; file += 1) {
      const point = display(file, flipped ? 10 : 1, flipped);
      const actual = flipped ? 8 - file : file;
      lines.push(`<text class="coord" x="${point.x}" y="${point.y + 0.7}" text-anchor="middle">${FILES[actual]}</text>`);
    }
    for (let rank = 1; rank <= 10; rank += 1) {
      const point = display(flipped ? 8 : 0, rank, flipped);
      lines.push(`<text class="coord rank" x="${point.x - 0.72}" y="${point.y + 0.08}" text-anchor="middle">${rank}</text>`);
    }
    this.svg.innerHTML = lines.join("");
  }

  private drawMarks(model: BoardModel): void {
    this.svg.querySelectorAll(".dyn").forEach((node) => node.remove());
    const group = document.createElementNS(SVG, "g");
    group.setAttribute("class", "dyn");
    for (const square of model.last) {
      const point = display(square.file, square.rank, model.flipped);
      const mark = document.createElementNS(SVG, "circle");
      mark.setAttribute("class", "last");
      mark.setAttribute("cx", String(point.x));
      mark.setAttribute("cy", String(point.y));
      mark.setAttribute("r", "0.46");
      group.append(mark);
    }
    for (const target of model.targets) {
      const point = display(target.file, target.rank, model.flipped);
      const mark = document.createElementNS(SVG, "circle");
      mark.setAttribute("class", target.capture ? "capture" : "quiet");
      mark.setAttribute("cx", String(point.x));
      mark.setAttribute("cy", String(point.y));
      mark.setAttribute("r", target.capture ? "0.4" : "0.13");
      group.append(mark);
    }
    this.svg.append(group);
  }

  private drawHits(model: BoardModel): void {
    this.hits.replaceChildren();
    for (let rank = 1; rank <= 10; rank += 1) {
      for (let file = 0; file < 9; file += 1) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "sq";
        button.dataset.square = `${FILES[file]}${rank}`;
        const point = display(file, rank, model.flipped);
        button.style.left = pctX(point.x);
        button.style.top = pctY(point.y);
        button.style.width = `${(1 / COLS) * 100}%`;
        button.style.height = `${(1 / ROWS) * 100}%`;
        this.hits.append(button);
      }
    }
    this.updateHits(model);
  }

  private updateHits(model: BoardModel): void {
    const pieceBySquare = new Map(model.pieces.map((piece) => [`${FILES[piece.file]}${piece.rank}`, piece]));
    for (const button of this.hits.querySelectorAll<HTMLButtonElement>(".sq")) {
      const name = button.dataset.square || "";
      const piece = pieceBySquare.get(name);
      const hanja = piece ? HANJA[piece.color][piece.type] : "";
      button.setAttribute("aria-label", hanja ? `${name} ${hanja}` : name);
      button.disabled = !model.interactive;
      button.setAttribute("aria-pressed", piece?.selected ? "true" : "false");
    }
  }

  private drawPieces(model: BoardModel): void {
    const seen = new Set<string>();
    for (const piece of model.pieces) {
      seen.add(piece.id);
      let node = this.pieceNodes.get(piece.id);
      if (!node) {
        node = document.createElement("div");
        node.className = "piece";
        node.append(pieceFace(piece.color, piece.type));
        this.pieceNodes.set(piece.id, node);
      }
      const point = display(piece.file, piece.rank, model.flipped);
      node.style.left = pctX(point.x);
      node.style.top = pctY(point.y);
      node.style.width = `${(0.86 / COLS) * 100}%`;
      if (!node.parentElement) this.pieces.append(node);
      node.classList.toggle("cho", piece.color === "cho");
      node.classList.toggle("han", piece.color === "han");
      node.classList.toggle("selected", piece.selected);
      node.classList.toggle("check", piece.check);
      node.classList.toggle("moved", piece.moved);
      node.setAttribute("aria-hidden", "true");
      const text = node.querySelector("text");
      if (text) text.textContent = HANJA[piece.color][piece.type];
    }
    for (const [id, node] of this.pieceNodes) {
      if (seen.has(id)) continue;
      node.remove();
      this.pieceNodes.delete(id);
    }
  }
}

function palacePaths(): [[number, number], [number, number], [number, number]][] {
  return [
    [[3, 1], [4, 2], [5, 3]],
    [[5, 1], [4, 2], [3, 3]],
    [[3, 8], [4, 9], [5, 10]],
    [[5, 8], [4, 9], [3, 10]],
  ];
}

function campMarks(): [number, number][] {
  return [
    [1, 3], [7, 3], [1, 8], [7, 8],
    [0, 4], [2, 4], [4, 4], [6, 4], [8, 4],
    [0, 7], [2, 7], [4, 7], [6, 7], [8, 7],
  ];
}

function cornerMark(point: { x: number; y: number }): string {
  const g = 0.1;
  const d = 0.12;
  const arms = [
    [point.x - g, point.y - g, -1, -1],
    [point.x + g, point.y - g, 1, -1],
    [point.x - g, point.y + g, -1, 1],
    [point.x + g, point.y + g, 1, 1],
  ];
  return arms
    .map(([x, y, sx, sy]) => {
      return `<path class="mark" d="M${x + sx * d} ${y} H${x} V${y + sy * d}"></path>`;
    })
    .join("");
}

function pieceFace(color: Side, type: PieceType): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("class", "face");
  const outer = document.createElementNS(SVG, "polygon");
  outer.setAttribute("class", "rim");
  outer.setAttribute("points", "30,4 70,4 96,30 96,70 70,96 30,96 4,70 4,30");
  const inner = document.createElementNS(SVG, "polygon");
  inner.setAttribute("class", "inset");
  inner.setAttribute("points", "33,11 67,11 89,33 89,67 67,89 33,89 11,67 11,33");
  const text = document.createElementNS(SVG, "text");
  text.setAttribute("x", "50");
  text.setAttribute("y", "57");
  text.setAttribute("text-anchor", "middle");
  text.textContent = HANJA[color][type];
  svg.append(outer, inner, text);
  return svg;
}

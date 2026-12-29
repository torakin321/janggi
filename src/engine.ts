import { levelById, thinkBudget } from "./levels";

export interface SearchInfo {
  depth: number;
  cp: number | null;
  mate: number | null;
  pv: string[];
  nps: number | null;
  nodes: number | null;
}

interface JobFlag {
  cancel: boolean;
}

function asset(path: string): string {
  return new URL(path, document.baseURI).href;
}

function parseInfo(line: string): SearchInfo | null {
  if (!line.startsWith("info ") || !line.includes(" score ") || !line.includes(" pv ")) return null;
  if (/\b(lowerbound|upperbound)\b/.test(line)) return null;
  const multi = /multipv (\d+)/.exec(line);
  if (multi && multi[1] !== "1") return null;
  const depth = /depth (\d+)/.exec(line);
  if (!depth) return null;
  const cp = /score cp (-?\d+)/.exec(line);
  const mate = /score mate (-?\d+)/.exec(line);
  const nps = /nps (\d+)/.exec(line);
  const nodes = /nodes (\d+)/.exec(line);
  const pv = line.slice(line.indexOf(" pv ") + 4).trim().split(/\s+/);
  return {
    depth: Number(depth[1]),
    cp: cp ? Number(cp[1]) : null,
    mate: mate ? Number(mate[1]) : null,
    pv,
    nps: nps ? Number(nps[1]) : null,
    nodes: nodes ? Number(nodes[1]) : null,
  };
}

export class EngineClient {
  nnue: "unknown" | "on" | "off" = "unknown";
  nnueDetail = "";
  ready = false;
  lastInfo: SearchInfo | null = null;
  failed = "";
  private searching = false;
  private bestResolve: ((move: string) => void) | null = null;
  private waiters: ((line: string) => void)[] = [];
  private tail: Promise<void> = Promise.resolve();
  private latest: JobFlag | null = null;
  private evalWaiters = new Map<string, () => void>();
  private variant = "";

  constructor(
    private worker: Worker,
    private onUpdate: () => void,
  ) {
    worker.onmessage = (event: MessageEvent<{ type: string; line?: string; error?: string; variant?: string }>) => {
      const data = event.data;
      if (!data) return;
      if (data.type === "eval-ready") {
        const ready = this.evalWaiters.get(data.variant || "");
        this.evalWaiters.delete(data.variant || "");
        ready?.();
        return;
      }
      if (data.type === "error") {
        this.failed = data.error || "engine error";
        this.onUpdate();
        return;
      }
      if (data.type === "line" && data.line) this.onLine(data.line);
    };
  }

  static create(onUpdate: () => void): Promise<EngineClient> {
    const worker = new Worker(asset("engine/uci-worker.js"));
    const client = new EngineClient(worker, onUpdate);
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("engine boot timeout")), 40000);
      const onBoot = (event: MessageEvent<{ type?: string; error?: string }>) => {
        if (event.data?.type === "booted") {
          window.clearTimeout(timer);
          worker.removeEventListener("message", onBoot);
          resolve(client);
        } else if (event.data?.type === "error") {
          window.clearTimeout(timer);
          worker.removeEventListener("message", onBoot);
          reject(new Error(event.data.error || "engine boot failed"));
        }
      };
      worker.addEventListener("message", onBoot);
      worker.addEventListener("error", () => {
        window.clearTimeout(timer);
        reject(new Error("engine worker failed"));
      }, { once: true });
    });
  }

  private send(command: string): void {
    this.worker.postMessage({ command });
  }

  private onLine(line: string): void {
    const lower = line.toLowerCase();
    if (lower.includes("nnue") && (lower.includes("enabled") || lower.includes("evaluation using"))) {
      this.nnue = "on";
      this.nnueDetail = line;
    } else if (lower.includes("nnue") && (lower.includes("error") || lower.includes("failed") || lower.includes("could not"))) {
      this.nnue = "off";
      this.nnueDetail = line;
    }
    const info = parseInfo(line);
    if (info) {
      this.lastInfo = info;
      this.onUpdate();
    }
    if (line.startsWith("bestmove ")) {
      this.searching = false;
      const move = line.split(/\s+/)[1] || "(none)";
      const resolve = this.bestResolve;
      this.bestResolve = null;
      resolve?.(move);
    }
    for (const waiter of [...this.waiters]) waiter(line);
  }

  private waitFor(predicate: (line: string) => boolean, timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.waiters = this.waiters.filter((waiter) => waiter !== onLine);
        reject(new Error("engine timed out"));
      }, timeoutMs);
      const onLine = (line: string) => {
        if (!predicate(line)) return;
        window.clearTimeout(timer);
        this.waiters = this.waiters.filter((waiter) => waiter !== onLine);
        resolve();
      };
      this.waiters.push(onLine);
    });
  }

  async boot(hashMb: number): Promise<void> {
    const uciok = this.waitFor((line) => line === "uciok", 20000);
    this.send("uci");
    await uciok;
    this.send("setoption name VariantPath value /variants.ini");
    await this.useVariant("janggi_b0p1f1");
    this.send("setoption name Use NNUE value true");
    this.send("setoption name Threads value 1");
    this.send(`setoption name Hash value ${hashMb}`);
    const ready = this.waitFor((line) => line === "readyok", 20000);
    this.send("isready");
    await ready;
    this.ready = true;
    this.onUpdate();
  }

  async useVariant(variant: string): Promise<void> {
    if (this.variant === variant) return;
    this.variant = variant;
    const ready = new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("nnue file timeout")), 15000);
      this.evalWaiters.set(variant, () => {
        window.clearTimeout(timer);
        resolve();
      });
    });
    this.worker.postMessage({ type: "eval", variant });
    await ready;
    this.send(`setoption name UCI_Variant value ${variant}`);
    this.send(`setoption name EvalFile value /${variant}.nnue`);
  }

  go(fen: string, levelId: number, thinkMs: number, searchmoves: string[] = []): Promise<string | null> {
    if (this.latest) this.latest.cancel = true;
    if (this.searching) this.send("stop");
    const flag: JobFlag = { cancel: false };
    this.latest = flag;
    const job = this.tail.then(async () => {
      if (flag.cancel) return null;
      const level = levelById(levelId);
      const ms = thinkBudget(levelId, thinkMs);
      this.send(`setoption name Skill Level value ${level.skill}`);
      const ready = this.waitFor((line) => line === "readyok", 15000);
      this.send("isready");
      await ready;
      if (flag.cancel) return null;
      this.lastInfo = null;
      this.send(`position fen ${fen}`);
      this.searching = true;
      const allowed = searchmoves.length ? ` searchmoves ${searchmoves.join(" ")}` : "";
      this.send(`go depth ${level.depth} movetime ${ms}${allowed}`);
      const best = await new Promise<string>((resolve) => {
        this.bestResolve = resolve;
      });
      this.searching = false;
      this.bestResolve = null;
      if (flag.cancel || best === "(none)") return null;
      return best;
    });
    this.tail = job.then(
      () => undefined,
      () => undefined,
    );
    return job;
  }

  invalidate(): void {
    if (this.latest) this.latest.cancel = true;
    if (this.searching) this.send("stop");
  }
}

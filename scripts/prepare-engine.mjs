import { access, constants, cp, mkdir } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const engineSrc = path.dirname(require.resolve("fairy-stockfish-nnue.wasm/package.json"));
const engineDest = path.join(root, "public", "engine");
await mkdir(engineDest, { recursive: true });
for (const file of ["stockfish.js", "stockfish.wasm", "stockfish.worker.js", "AUTHORS", "Copying.txt"]) {
  await cp(path.join(engineSrc, file), path.join(engineDest, file));
}

const rulesDest = path.join(root, "public", "rules");
await mkdir(rulesDest, { recursive: true });
const ffishDir = path.dirname(require.resolve("ffish-es6/package.json"));
await cp(path.join(ffishDir, "ffish.js"), path.join(rulesDest, "ffish.js"));
await cp(path.join(ffishDir, "ffish.wasm"), path.join(rulesDest, "ffish.wasm"));

const nnue = path.join(engineDest, "janggi-9991472750de.nnue");
try {
  await access(nnue, constants.R_OK);
} catch {
  console.error(`Missing Janggi NNUE at ${nnue}`);
  process.exit(1);
}

console.log("Prepared Fairy-Stockfish WASM, ffish, and the Janggi NNUE.");

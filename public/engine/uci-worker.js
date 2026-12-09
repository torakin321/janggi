/* Fairy-Stockfish UCI worker. GPL-3.0-or-later. The NNUE filename must start with "janggi". */
"use strict";

const NNUE_NAME = "janggi-9991472750de.nnue";
let engine = null;
const pending = [];

function emit(line) {
  postMessage({ type: "line", line: String(line) });
}

async function boot() {
  importScripts("stockfish.js");
  const response = await fetch(new URL(NNUE_NAME, self.location.href));
  if (!response.ok) throw new Error("NNUE HTTP " + response.status);
  const nnue = new Uint8Array(await response.arrayBuffer());
  const scriptUrl = new URL("stockfish.js", self.location.href).href;
  engine = await Stockfish({ mainScriptUrlOrBlob: scriptUrl });
  engine.FS.writeFile("/" + NNUE_NAME, nnue);
  engine.addMessageListener(emit);
  postMessage({ type: "booted" });
  for (const command of pending.splice(0)) engine.postMessage(command);
}

self.onmessage = (event) => {
  const command = event.data && event.data.command;
  if (typeof command !== "string") return;
  if (!engine) pending.push(command);
  else engine.postMessage(command);
};

boot().catch((error) => {
  postMessage({
    type: "error",
    error: error && error.stack ? String(error.stack) : String(error),
  });
});

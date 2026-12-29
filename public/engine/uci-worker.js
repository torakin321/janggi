/* Fairy-Stockfish UCI worker. GPL-3.0-or-later. The NNUE filename must start with "janggi". */
"use strict";

const NNUE_NAME = "janggi-9991472750de.nnue";
let engine = null;
let nnueBytes = null;
const pending = [];

function emit(line) {
  postMessage({ type: "line", line: String(line) });
}

async function boot() {
  importScripts("stockfish.js");
  const response = await fetch(new URL(NNUE_NAME, self.location.href));
  if (!response.ok) throw new Error("NNUE HTTP " + response.status);
  nnueBytes = new Uint8Array(await response.arrayBuffer());
  const scriptUrl = new URL("stockfish.js", self.location.href).href;
  engine = await Stockfish({ mainScriptUrlOrBlob: scriptUrl });
  engine.FS.writeFile("/" + NNUE_NAME, nnueBytes);
  const variants = await fetch(new URL("../variants.ini", self.location.href));
  if (!variants.ok) throw new Error("variants.ini HTTP " + variants.status);
  engine.FS.writeFile("/variants.ini", await variants.text());
  engine.addMessageListener(emit);
  postMessage({ type: "booted" });
  for (const item of pending.splice(0)) deliver(item);
}

function deliver(data) {
  if (data && data.type === "eval" && typeof data.variant === "string") {
    if (!engine || !nnueBytes) {
      pending.push(data);
      return;
    }
    engine.FS.writeFile("/" + data.variant + ".nnue", nnueBytes);
    postMessage({ type: "eval-ready", variant: data.variant });
    return;
  }
  const command = typeof data === "string" ? data : data && data.command;
  if (typeof command !== "string") return;
  if (!engine) pending.push(command);
  else engine.postMessage(command);
}

self.onmessage = (event) => {
  deliver(event.data || {});
};

boot().catch((error) => {
  postMessage({
    type: "error",
    error: error && error.stack ? String(error.stack) : String(error),
  });
});

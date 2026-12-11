// Draws strokes at pointer speed into a board with a live BoardLog, then reports
// how the 250 ms batching changes entry count and bytes, and how long rebuilding
// the final state takes. Usage: node server/scripts/measure-log.ts [strokes] [points]
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import * as Y from "yjs";
import { beginStroke, extendStroke, readStrokes } from "@tidewall/board";
import { defaultLimits } from "../src/app.ts";
import { BoardLog, stateAt, timeline } from "../src/log/board-log.ts";
import { FileLogStore } from "../src/log/file-store.ts";

const strokes = Number(process.argv[2] ?? 10);
const pointsPerStroke = Number(process.argv[3] ?? 60);
const sampleMs = 16; // about 60 pointer events a second

const dir = await mkdtemp(join(tmpdir(), "tidewall-measure-"));
const store = new FileLogStore(dir);
const doc = new Y.Doc();
const log = await BoardLog.open(store, "measure", doc, defaultLimits.log);
let rawUpdates = 0;
let rawBytes = 0;
doc.on("update", (update: Uint8Array) => {
  rawUpdates += 1;
  rawBytes += update.byteLength;
  log.record(update, doc);
});

for (let s = 0; s < strokes; s++) {
  const id = `s${s}`;
  beginStroke(doc, id, { colour: "#1f4bff", size: 8 }, "measure", [0, s * 20, 0.5]);
  for (let p = 1; p < pointsPerStroke; p++) {
    await sleep(sampleMs);
    extendStroke(doc, id, [[p * 5, s * 20 + Math.sin(p / 5) * 10, 0.5]]);
  }
}
await log.flush(doc);

const entries = await timeline(store, "measure");
const logBytes = (await stat(join(dir, "measure", "log"))).size;
const started = performance.now();
const rebuilt = await stateAt(store, "measure");
const rebuildMs = performance.now() - started;
const finalState = Y.encodeStateAsUpdate(doc).byteLength;

console.log(
  JSON.stringify(
    {
      strokes,
      pointsPerStroke,
      rawUpdates,
      rawBytes,
      logEntries: entries.length,
      logBytes,
      finalStateBytes: finalState,
      rebuildMs: Number(rebuildMs.toFixed(1)),
      rebuiltStrokes: readStrokes(rebuilt).length,
    },
    null,
    2,
  ),
);
await rm(dir, { recursive: true, force: true });

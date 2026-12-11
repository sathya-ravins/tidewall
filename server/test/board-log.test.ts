import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { beginStroke, readStrokes } from "@tidewall/board";
import { BoardLog, stateAt, timeline } from "../src/log/board-log.ts";
import { FileLogStore } from "../src/log/file-store.ts";
import {
  decodeCheckpoint,
  encodeCheckpoint,
  pickCheckpoint,
  type LogStore,
} from "../src/log/records.ts";

const pen = { colour: "#1f4bff", size: 8 };

describe("board log", () => {
  let dir: string;
  let store: FileLogStore;
  let clock: number;
  const options = () => ({ batchMs: 1000, checkpointEvery: 3, now: () => clock });

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "tidewall-log-"));
    store = new FileLogStore(dir);
    clock = 1_000;
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  /** Opens a live log on `doc` and records each change made to it. */
  async function live(board = "b1") {
    const doc = new Y.Doc();
    const log = await BoardLog.open(store, board, doc, options());
    doc.on("update", (update: Uint8Array) => log.record(update, doc));
    return { doc, log };
  }

  async function drawAndFlush(doc: Y.Doc, log: BoardLog, id: string) {
    beginStroke(doc, id, pen, "ada", [0, 0, 0.5], clock);
    clock += 1000;
    await log.flush(doc);
  }

  it("merges updates inside one batch into a single entry", async () => {
    const { doc, log } = await live();
    beginStroke(doc, "a", pen, "ada", [0, 0, 0.5]);
    beginStroke(doc, "b", pen, "ada", [1, 1, 0.5]);
    await log.flush(doc);
    expect(await timeline(store, "b1")).toEqual([{ seq: 1, at: 1000 }]);
  });

  it("flushes on its own after the batch window", async () => {
    vi.useFakeTimers();
    try {
      const { doc } = await live();
      beginStroke(doc, "a", pen, "ada", [0, 0, 0.5]);
      await vi.advanceTimersByTimeAsync(1000);
    } finally {
      vi.useRealTimers();
    }
    await vi.waitFor(async () => expect(await timeline(store, "b1")).toHaveLength(1));
  });

  it("writes a checkpoint every N entries and reloads from it", async () => {
    const { doc, log } = await live();
    for (const id of ["a", "b", "c", "d"]) await drawAndFlush(doc, log, id);
    expect((await store.checkpoint("b1"))?.seq).toBe(3);

    const reloaded = new Y.Doc();
    await BoardLog.open(store, "b1", reloaded, options());
    expect(readStrokes(reloaded).map((s) => s.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("continues numbering after a reload", async () => {
    const first = await live();
    await drawAndFlush(first.doc, first.log, "a");
    const second = await live();
    await drawAndFlush(second.doc, second.log, "b");
    expect((await timeline(store, "b1")).map((p) => p.seq)).toEqual([1, 2]);
  });

  it("rebuilds the board as it stood at any entry", async () => {
    const { doc, log } = await live();
    for (const id of ["a", "b", "c", "d", "e"]) await drawAndFlush(doc, log, id);
    const ids = async (seq?: number) =>
      readStrokes(await stateAt(store, "b1", seq)).map((s) => s.id);
    expect(await ids(0)).toEqual([]);
    expect(await ids(2)).toEqual(["a", "b"]);
    expect(await ids(4)).toEqual(["a", "b", "c", "d"]);
    expect(await ids()).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("does nothing when there is nothing to flush", async () => {
    const { doc, log } = await live();
    await log.flush(doc);
    expect(await timeline(store, "b1")).toEqual([]);
  });

  it("reports a failed write and checkpoints the next entry to recover", async () => {
    const failing: LogStore = {
      ...store,
      entries: (b, a) => store.entries(b, a),
      checkpoint: (b, s) => store.checkpoint(b, s),
      writeCheckpoint: (b, c) => store.writeCheckpoint(b, c),
      append: vi
        .fn()
        .mockRejectedValueOnce(new Error("disk full"))
        .mockImplementation((b, e) => store.append(b, e)),
    };
    const errors: unknown[] = [];
    const doc = new Y.Doc();
    const log = await BoardLog.open(failing, "b1", doc, {
      ...options(),
      checkpointEvery: 100,
      onError: (e) => errors.push(e),
    });
    doc.on("update", (update: Uint8Array) => log.record(update, doc));
    await drawAndFlush(doc, log, "a");
    await drawAndFlush(doc, log, "b");
    expect(errors).toHaveLength(1);
    expect((await store.checkpoint("b1"))?.seq).toBe(2);
    expect(readStrokes(await stateAt(store, "b1")).map((s) => s.id)).toEqual(["a", "b"]);
  });
});

describe("records", () => {
  it("round-trips a checkpoint", () => {
    const checkpoint = { seq: 7, at: 123, state: new Uint8Array([1, 2, 3]) };
    expect(decodeCheckpoint(encodeCheckpoint(checkpoint))).toEqual(checkpoint);
  });

  it("rejects an empty checkpoint", () => {
    expect(() => decodeCheckpoint(new Uint8Array())).toThrow("empty checkpoint");
  });

  it("picks the newest checkpoint not after the requested entry", () => {
    expect(pickCheckpoint([3, 6, 9], 7)).toBe(6);
    expect(pickCheckpoint([3, 6, 9])).toBe(9);
    expect(pickCheckpoint([3, 6, 9], 2)).toBeNull();
  });

  it("returns nothing for a board that was never written", async () => {
    const store = new FileLogStore(join(tmpdir(), "tidewall-missing"));
    expect(await store.entries("nobody")).toEqual([]);
    expect(await store.checkpoint("nobody")).toBeNull();
  });
});

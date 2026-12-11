import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { beginStroke, readStrokes } from "@tidewall/board";
import { buildApp, defaultLimits } from "../src/app.ts";
import { forkName } from "../src/history-routes.ts";
import { FileLogStore } from "../src/log/file-store.ts";

const pen = { colour: "#1f4bff", size: 8 };

describe("history routes", () => {
  let app: FastifyInstance;
  let dir: string;
  let store: FileLogStore;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "tidewall-history-"));
    store = new FileLogStore(dir);
    app = await buildApp({ ...defaultLimits, log: { batchMs: 10, checkpointEvery: 2 }, store });
    // Three entries, one stroke each, written straight to the store.
    const doc = new Y.Doc();
    for (const [seq, id] of [
      [1, "a"],
      [2, "b"],
      [3, "c"],
    ] as const) {
      const before = Y.encodeStateVector(doc);
      beginStroke(doc, id, pen, "ada", [seq, seq, 0.5], seq);
      await store.append("demo", [
        { seq, at: seq * 1000, update: Y.encodeStateAsUpdate(doc, before) },
      ]);
    }
  });

  afterEach(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  const strokesAt = async (board: string, seq?: number) => {
    const response = await app.inject(
      `/api/boards/${board}/state${seq === undefined ? "" : `?seq=${seq}`}`,
    );
    expect(response.statusCode).toBe(200);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, response.rawPayload);
    return { doc, ids: readStrokes(doc).map((s) => s.id) };
  };

  it("lists the timeline", async () => {
    const response = await app.inject("/api/boards/demo/timeline");
    expect(response.json()).toEqual({
      points: [
        { seq: 1, at: 1000 },
        { seq: 2, at: 2000 },
        { seq: 3, at: 3000 },
      ],
    });
  });

  it("returns the board as it was at a point", async () => {
    expect((await strokesAt("demo", 0)).ids).toEqual([]);
    expect((await strokesAt("demo", 2)).ids).toEqual(["a", "b"]);
    expect((await strokesAt("demo")).ids).toEqual(["a", "b", "c"]);
  });

  it("forks a past point into a new board that records where it came from", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/boards/demo/fork",
      payload: { seq: 2 },
    });
    expect(response.statusCode).toBe(201);
    const { board } = response.json<{ board: string }>();
    expect(board).toMatch(/^demo-fork-[0-9a-f]{6}$/);
    const fork = await strokesAt(board);
    expect(fork.ids).toEqual(["a", "b"]);
    expect(fork.doc.getMap("meta").get("forkedFrom")).toEqual({ board: "demo", seq: 2, at: 2000 });
    expect(
      (await app.inject(`/api/boards/${board}/timeline`)).json<{ points: unknown[] }>().points,
    ).toHaveLength(1);
  });

  it("refuses a fork from a point that does not exist", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/boards/demo/fork",
      payload: { seq: 99 },
    });
    expect(response.statusCode).toBe(404);
  });

  it("rejects bad ids and bodies", async () => {
    expect((await app.inject("/api/boards/..%2F..%2Fetc/timeline")).statusCode).toBe(400);
    expect((await app.inject("/api/boards/demo/state?seq=-1")).statusCode).toBe(400);
    const badBody = await app.inject({
      method: "POST",
      url: "/api/boards/demo/fork",
      payload: { seq: "x" },
    });
    expect(badBody.statusCode).toBe(400);
  });

  it("names forks of forks from the original board", () => {
    expect(forkName("demo-fork-abc123", () => "def456")).toBe("demo-fork-def456");
    expect(forkName("x".repeat(63), () => "000000")).toHaveLength(62);
  });
});

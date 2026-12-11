import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { beginStroke, extendStroke, readStrokes } from "@tidewall/board";
import { buildApp, defaultLimits } from "../src/app.ts";
import { FileLogStore } from "../src/log/file-store.ts";
import { connect, listen, until, type Client } from "./helpers.ts";

const pen = { colour: "#1f4bff", size: 8 };

describe("sync server", () => {
  let app: FastifyInstance;
  let url: string;
  let dataDir: string;
  const clients: Client[] = [];

  const start = async () => {
    app = await buildApp({
      ...defaultLimits,
      log: { batchMs: 20, checkpointEvery: 3 },
      store: new FileLogStore(dataDir),
    });
    url = await listen(app);
  };

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), "tidewall-"));
    await start();
  });

  afterEach(async () => {
    for (const { provider } of clients.splice(0)) provider.destroy();
    await app.close();
    await rm(dataDir, { recursive: true, force: true });
  });

  const joinBoard = async (board: string) => {
    const client = await connect(url, board);
    clients.push(client);
    return client;
  };

  it("relays a stroke from one client to another while it is drawn", async () => {
    const alice = await joinBoard("sync-demo");
    const bob = await joinBoard("sync-demo");
    beginStroke(alice.doc, "s1", pen, "alice", [0, 0, 0.5]);
    await until(() => readStrokes(bob.doc).length === 1);
    extendStroke(alice.doc, "s1", [[10, 10, 0.5]]);
    await until(() => readStrokes(bob.doc)[0]?.points.length === 2);
  });

  it("sends existing strokes to a client that joins late", async () => {
    const alice = await joinBoard("late-join");
    beginStroke(alice.doc, "s1", pen, "alice", [0, 0, 0.5]);
    const bob = await joinBoard("late-join");
    await until(() => readStrokes(bob.doc).length === 1);
  });

  it("converges after concurrent edits from both sides", async () => {
    const alice = await joinBoard("concurrent");
    const bob = await joinBoard("concurrent");
    beginStroke(alice.doc, "a", pen, "alice", [0, 0, 0.5], 1);
    beginStroke(bob.doc, "b", pen, "bob", [5, 5, 0.5], 2);
    await until(() => readStrokes(alice.doc).length === 2 && readStrokes(bob.doc).length === 2);
    expect(readStrokes(alice.doc)).toEqual(readStrokes(bob.doc));
  });

  it("keeps boards apart", async () => {
    const alice = await joinBoard("board-one");
    const bob = await joinBoard("board-two");
    beginStroke(alice.doc, "s1", pen, "alice", [0, 0, 0.5]);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(readStrokes(bob.doc)).toEqual([]);
  });

  it("closes a connection to an invalid board id", async () => {
    const socket = new WebSocket(`${url}/..%2Fetc`);
    const code = await new Promise<number>((resolve) =>
      socket.addEventListener("close", (e) => resolve(e.code)),
    );
    expect(code).toBe(1008);
  });

  it("closes a connection that sends malformed binary", async () => {
    const socket = new WebSocket(`${url}/garbled`);
    await new Promise((resolve) => socket.addEventListener("open", resolve));
    const closed = new Promise<number>((resolve) =>
      socket.addEventListener("close", (e) => resolve(e.code)),
    );
    socket.send(new Uint8Array([0, 2, 255]));
    expect(await closed).toBe(1007);
  });

  it("drops the room once everyone has left", async () => {
    const alice = await joinBoard("short-lived");
    const health = async () => (await app.inject("/api/health")).json<{ rooms: number }>();
    expect((await health()).rooms).toBe(1);
    alice.provider.destroy();
    await expect.poll(async () => (await health()).rooms).toBe(0);
  });

  it("keeps a board across a server restart", async () => {
    const alice = await joinBoard("durable");
    for (let i = 0; i < 5; i++) {
      beginStroke(alice.doc, `s${i}`, pen, "alice", [i, i, 0.5]);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    alice.provider.destroy();
    await app.close();
    await start();
    const bob = await joinBoard("durable");
    await until(() => readStrokes(bob.doc).length === 5);
  });
});

import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { beginStroke, extendStroke, readStrokes } from "@tidewall/board";
import { buildApp, defaultOptions } from "../src/app.ts";
import { connect, listen, until, type Client } from "./helpers.ts";

const pen = { colour: "#1f4bff", size: 8 };

describe("sync server", () => {
  let app: FastifyInstance;
  let url: string;
  const clients: Client[] = [];

  beforeEach(async () => {
    app = await buildApp(defaultOptions);
    url = await listen(app);
  });

  afterEach(async () => {
    for (const { provider } of clients.splice(0)) provider.destroy();
    await app.close();
  });

  const join = async (board: string) => {
    const client = await connect(url, board);
    clients.push(client);
    return client;
  };

  it("relays a stroke from one client to another while it is drawn", async () => {
    const alice = await join("sync-demo");
    const bob = await join("sync-demo");
    beginStroke(alice.doc, "s1", pen, "alice", [0, 0, 0.5]);
    await until(() => readStrokes(bob.doc).length === 1);
    extendStroke(alice.doc, "s1", [[10, 10, 0.5]]);
    await until(() => readStrokes(bob.doc)[0]?.points.length === 2);
  });

  it("sends existing strokes to a client that joins late", async () => {
    const alice = await join("late-join");
    beginStroke(alice.doc, "s1", pen, "alice", [0, 0, 0.5]);
    const bob = await join("late-join");
    await until(() => readStrokes(bob.doc).length === 1);
  });

  it("converges after concurrent edits from both sides", async () => {
    const alice = await join("concurrent");
    const bob = await join("concurrent");
    beginStroke(alice.doc, "a", pen, "alice", [0, 0, 0.5], 1);
    beginStroke(bob.doc, "b", pen, "bob", [5, 5, 0.5], 2);
    await until(() => readStrokes(alice.doc).length === 2 && readStrokes(bob.doc).length === 2);
    expect(readStrokes(alice.doc)).toEqual(readStrokes(bob.doc));
  });

  it("keeps boards apart", async () => {
    const alice = await join("board-one");
    const bob = await join("board-two");
    beginStroke(alice.doc, "s1", pen, "alice", [0, 0, 0.5]);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(readStrokes(bob.doc)).toEqual([]);
  });

  it("closes a connection to an invalid board id", async () => {
    const socket = new WebSocket(`${url}/..%2Fetc`);
    const code = await new Promise<number>((resolve) => socket.addEventListener("close", (e) => resolve(e.code)));
    expect(code).toBe(1008);
  });

  it("closes a connection that sends malformed binary", async () => {
    const socket = new WebSocket(`${url}/garbled`);
    await new Promise((resolve) => socket.addEventListener("open", resolve));
    const closed = new Promise<number>((resolve) => socket.addEventListener("close", (e) => resolve(e.code)));
    socket.send(new Uint8Array([0, 2, 255]));
    expect(await closed).toBe(1007);
  });

  it("drops the room once everyone has left", async () => {
    const alice = await join("short-lived");
    const health = async () => (await app.inject("/api/health")).json<{ rooms: number }>();
    expect((await health()).rooms).toBe(1);
    alice.provider.destroy();
    await expect.poll(async () => (await health()).rooms).toBe(0);
  });
});

import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { boardId } from "@tidewall/board";
import * as Y from "yjs";
import { z } from "zod";
import { stateAt, timeline } from "./log/board-log.ts";
import type { LogStore } from "./log/records.ts";
import type { Rooms } from "./rooms.ts";

const boardParams = z.object({ board: boardId });
const stateQuery = z.object({ seq: z.coerce.number().int().min(0).optional() });
const forkBody = z.object({ seq: z.number().int().min(0) });

/** Name for a fork: the source id with a short random suffix, kept within the id limit. */
export function forkName(source: string, random = () => randomBytes(3).toString("hex")): string {
  const base = source.replace(/-fork-[0-9a-f]{6}$/, "").slice(0, 50);
  return `${base}-fork-${random()}`;
}

export function registerHistoryRoutes(app: FastifyInstance, store: LogStore, rooms: Rooms): void {
  app.get("/api/boards/:board/timeline", async (request, reply) => {
    const params = boardParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: "invalid board id" });
    await rooms.flush(params.data.board);
    return { points: await timeline(store, params.data.board) };
  });

  app.get("/api/boards/:board/state", async (request, reply) => {
    const params = boardParams.safeParse(request.params);
    const query = stateQuery.safeParse(request.query);
    if (!params.success || !query.success)
      return reply.code(400).send({ error: "invalid request" });
    await rooms.flush(params.data.board);
    const doc = await stateAt(store, params.data.board, query.data.seq);
    return reply.type("application/octet-stream").send(Buffer.from(Y.encodeStateAsUpdate(doc)));
  });

  app.post("/api/boards/:board/fork", async (request, reply) => {
    const params = boardParams.safeParse(request.params);
    const body = forkBody.safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: "invalid request" });
    const source = params.data.board;
    await rooms.flush(source);
    const points = await timeline(store, source);
    const point = points.find((p) => p.seq === body.data.seq);
    if (body.data.seq !== 0 && point === undefined) {
      return reply.code(404).send({ error: "no such point in the board's history" });
    }

    const doc = await stateAt(store, source, body.data.seq);
    doc
      .getMap("meta")
      .set("forkedFrom", { board: source, seq: body.data.seq, at: point?.at ?? null });
    const state = Y.encodeStateAsUpdate(doc);
    const target = forkName(source);
    if ((await store.entries(target)).length > 0) {
      return reply.code(409).send({ error: "fork name already taken, try again" });
    }
    const now = Date.now();
    // The fork starts life as one entry plus a checkpoint, so it loads without
    // replaying the source's history; its own timeline begins at the fork.
    await store.append(target, [{ seq: 1, at: now, update: state }]);
    await store.writeCheckpoint(target, { seq: 1, at: now, state });
    return reply.code(201).send({ board: target });
  });
}

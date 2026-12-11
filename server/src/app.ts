import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import { boardId } from "@tidewall/board";
import { z } from "zod";
import type { BoardLogOptions } from "./log/board-log.ts";
import type { LogStore } from "./log/records.ts";
import { registerHistoryRoutes } from "./history-routes.ts";
import { Rooms } from "./rooms.ts";

export interface AppOptions {
  readonly store: LogStore;
  readonly log: BoardLogOptions;
  /** Largest single WebSocket message accepted, in bytes. */
  readonly maxPayloadBytes: number;
  /** Queued bytes after which a slow client is disconnected. */
  readonly maxBufferedBytes: number;
  /** Interval between pings; a peer that misses one is dropped. */
  readonly heartbeatMs: number;
  readonly logger?: boolean;
  /** Built web app to serve from /, so one container holds the whole app. */
  readonly webRoot?: string;
}

export const defaultLimits = {
  maxPayloadBytes: 1024 * 1024,
  maxBufferedBytes: 4 * 1024 * 1024,
  heartbeatMs: 30_000,
  log: { batchMs: 250, checkpointEvery: 200 },
} as const;

const CLOSE_POLICY = 1008;
const CLOSE_INVALID_DATA = 1007;
const CLOSE_INTERNAL_ERROR = 1011;

const boardParams = z.object({ board: boardId });

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false });
  const rooms = new Rooms(
    options.store,
    {
      ...options.log,
      onError: (error) => app.log.error({ err: error }, "update log write failed"),
    },
    options.maxBufferedBytes,
  );

  await app.register(websocket, { options: { maxPayload: options.maxPayloadBytes } });

  app.addHook("onClose", () => rooms.flushAll());

  app.get("/api/health", async () => ({ status: "ok", rooms: rooms.count }));
  registerHistoryRoutes(app, options.store, rooms);

  if (options.webRoot !== undefined) {
    await app.register(fastifyStatic, { root: options.webRoot });
  }

  app.get("/sync/:board", { websocket: true }, (socket, request) => {
    const params = boardParams.safeParse(request.params);
    if (!params.success) {
      socket.close(CLOSE_POLICY, "invalid board id");
      return;
    }
    const board = params.data.board;
    // Handlers are attached before the board has loaded; messages wait on the
    // same promise, so they are applied in arrival order once it resolves.
    const joined = rooms.join(board, socket);
    joined.catch((error: unknown) => {
      request.log.error({ err: error, board }, "could not open board");
      socket.close(CLOSE_INTERNAL_ERROR, "board unavailable");
    });

    let alive = true;
    socket.on("pong", () => {
      alive = true;
    });
    const heartbeat = setInterval(() => {
      if (!alive) {
        socket.terminate();
        return;
      }
      alive = false;
      socket.ping();
    }, options.heartbeatMs);

    socket.binaryType = "arraybuffer";
    socket.on("message", (data: ArrayBuffer) => {
      void joined.then(
        (room) => {
          try {
            room.receive(socket, new Uint8Array(data));
          } catch (error) {
            // lib0 throws on truncated or garbled binary; the client is broken, not the room.
            request.log.warn({ err: error, board }, "dropping malformed message");
            socket.close(CLOSE_INVALID_DATA, "malformed message");
          }
        },
        () => undefined,
      );
    });
    socket.on("close", () => {
      clearInterval(heartbeat);
      void rooms.leave(board, socket).catch((error: unknown) => {
        request.log.error({ err: error, board }, "could not close board");
      });
    });
  });

  return app;
}

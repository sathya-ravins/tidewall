import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import { boardId } from "@tidewall/board";
import { z } from "zod";
import { Room } from "./room.ts";

export interface AppOptions {
  /** Largest single WebSocket message accepted, in bytes. */
  readonly maxPayloadBytes: number;
  /** Queued bytes after which a slow client is disconnected. */
  readonly maxBufferedBytes: number;
  /** Interval between pings; a peer that misses one is dropped. */
  readonly heartbeatMs: number;
  readonly logger?: boolean;
}

export const defaultOptions: AppOptions = {
  maxPayloadBytes: 1024 * 1024,
  maxBufferedBytes: 4 * 1024 * 1024,
  heartbeatMs: 30_000,
};

const CLOSE_POLICY = 1008;
const CLOSE_INVALID_DATA = 1007;

const boardParams = z.object({ board: boardId });

export async function buildApp(options: AppOptions = defaultOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false });
  const rooms = new Map<string, Room>();

  const roomFor = (name: string): Room => {
    let room = rooms.get(name);
    if (room === undefined) {
      room = new Room(name, { maxBufferedBytes: options.maxBufferedBytes });
      rooms.set(name, room);
    }
    return room;
  };

  await app.register(websocket, { options: { maxPayload: options.maxPayloadBytes } });

  app.get("/api/health", async () => ({ status: "ok", rooms: rooms.size }));

  app.get("/sync/:board", { websocket: true }, (socket, request) => {
    const params = boardParams.safeParse(request.params);
    if (!params.success) {
      socket.close(CLOSE_POLICY, "invalid board id");
      return;
    }
    const room = roomFor(params.data.board);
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
      try {
        room.receive(socket, new Uint8Array(data));
      } catch (error) {
        // lib0 throws on truncated or garbled binary; the client is broken, not the room.
        request.log.warn({ err: error, board: room.name }, "dropping malformed message");
        socket.close(CLOSE_INVALID_DATA, "malformed message");
      }
    });
    socket.on("close", () => {
      clearInterval(heartbeat);
      room.leave(socket);
      if (room.size === 0) {
        room.destroy();
        rooms.delete(room.name);
      }
    });
    room.join(socket);
  });

  return app;
}

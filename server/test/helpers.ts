import type { FastifyInstance } from "fastify";
import { WebsocketProvider } from "y-websocket";
import * as Y from "yjs";

export async function listen(app: FastifyInstance): Promise<string> {
  await app.listen({ port: 0, host: "127.0.0.1" });
  const address = app.server.address();
  if (address === null || typeof address === "string") throw new Error("no port");
  return `ws://127.0.0.1:${address.port}/sync`;
}

export interface Client {
  doc: Y.Doc;
  provider: WebsocketProvider;
}

export async function connect(url: string, board: string): Promise<Client> {
  const doc = new Y.Doc();
  const provider = new WebsocketProvider(url, board, doc, { disableBc: true });
  await until(() => provider.synced);
  return { doc, provider };
}

export async function until(check: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error("timed out waiting for condition");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

import { resolve } from "node:path";
import { BlobServiceClient } from "@azure/storage-blob";
import { buildApp, defaultLimits } from "./app.ts";
import { BlobLogStore } from "./log/blob-store.ts";
import { FileLogStore } from "./log/file-store.ts";
import type { LogStore } from "./log/records.ts";

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? "127.0.0.1";

async function storeFromEnv(): Promise<LogStore> {
  // UseDevelopmentStorage=true points at Azurite. In Azure this would be an
  // account URL plus a managed identity rather than a connection string.
  const connection = process.env.TIDEWALL_BLOB_CONNECTION;
  if (connection !== undefined && connection !== "") {
    const name = process.env.TIDEWALL_BLOB_CONTAINER ?? "boards";
    const container = BlobServiceClient.fromConnectionString(connection).getContainerClient(name);
    // Terraform creates the container in Azure; Azurite starts empty.
    await container.createIfNotExists();
    return new BlobLogStore(container);
  }
  return new FileLogStore(resolve(process.env.TIDEWALL_DATA_DIR ?? ".data/boards"));
}

const app = await buildApp({ ...defaultLimits, store: await storeFromEnv(), logger: true });
await app.listen({ port, host });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}

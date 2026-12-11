import { resolve } from "node:path";
import { DefaultAzureCredential } from "@azure/identity";
import { BlobServiceClient } from "@azure/storage-blob";
import { buildApp, defaultLimits } from "./app.ts";
import { BlobLogStore } from "./log/blob-store.ts";
import { FileLogStore } from "./log/file-store.ts";
import type { LogStore } from "./log/records.ts";

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? "127.0.0.1";

async function storeFromEnv(): Promise<LogStore> {
  const containerName = process.env.TIDEWALL_BLOB_CONTAINER ?? "boards";
  // In Azure: the account URL and the app's managed identity, no keys. The
  // container already exists (Terraform) and the identity may not create one.
  const account = process.env.TIDEWALL_BLOB_ACCOUNT;
  if (account !== undefined && account !== "") {
    const service = new BlobServiceClient(account, new DefaultAzureCredential());
    return new BlobLogStore(service.getContainerClient(containerName));
  }
  // Locally: UseDevelopmentStorage=true points at Azurite.
  const connection = process.env.TIDEWALL_BLOB_CONNECTION;
  if (connection !== undefined && connection !== "") {
    const container =
      BlobServiceClient.fromConnectionString(connection).getContainerClient(containerName);
    // Terraform creates the container in Azure; Azurite starts empty.
    await container.createIfNotExists();
    return new BlobLogStore(container);
  }
  return new FileLogStore(resolve(process.env.TIDEWALL_DATA_DIR ?? ".data/boards"));
}

const webRoot = process.env.TIDEWALL_WEB_ROOT;
const app = await buildApp({
  ...defaultLimits,
  store: await storeFromEnv(),
  logger: true,
  ...(webRoot ? { webRoot: resolve(webRoot) } : {}),
});
await app.listen({ port, host });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}

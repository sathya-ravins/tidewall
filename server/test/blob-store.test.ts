import { BlobServiceClient, type ContainerClient } from "@azure/storage-blob";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BlobLogStore } from "../src/log/blob-store.ts";

// Runs against Azurite. CI starts it as a service container; locally run
// `npx -y -p azurite@3.38.0 azurite-blob --inMemoryPersistence` and set AZURITE=1.
const connection = "UseDevelopmentStorage=true";

describe.skipIf(process.env.AZURITE !== "1")("blob log store (Azurite)", () => {
  let container: ContainerClient;
  let store: BlobLogStore;

  beforeAll(async () => {
    const service = BlobServiceClient.fromConnectionString(connection);
    container = service.getContainerClient(`boards-${Date.now()}`);
    await container.create();
    store = new BlobLogStore(container);
  });

  afterAll(async () => {
    await container.deleteIfExists();
  });

  it("appends entries and reads them back in order", async () => {
    await store.append("b1", [{ seq: 1, at: 10, update: new Uint8Array([1]) }]);
    await store.append("b1", [
      { seq: 2, at: 20, update: new Uint8Array([2]) },
      { seq: 3, at: 30, update: new Uint8Array([3, 3]) },
    ]);
    expect((await store.entries("b1")).map((e) => e.seq)).toEqual([1, 2, 3]);
    expect((await store.entries("b1", 2)).map((e) => Array.from(e.update))).toEqual([[3, 3]]);
  });

  it("finds the right checkpoint", async () => {
    for (const seq of [3, 6, 12]) {
      await store.writeCheckpoint("b2", { seq, at: seq * 10, state: new Uint8Array([seq]) });
    }
    expect((await store.checkpoint("b2"))?.seq).toBe(12);
    expect((await store.checkpoint("b2", 11))?.seq).toBe(6);
    expect(await store.checkpoint("b2", 2)).toBeNull();
  });

  it("returns nothing for a board that was never written", async () => {
    expect(await store.entries("nobody")).toEqual([]);
    expect(await store.checkpoint("nobody")).toBeNull();
  });
});

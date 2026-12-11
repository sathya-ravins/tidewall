import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildApp, defaultLimits } from "../src/app.ts";
import { FileLogStore } from "../src/log/file-store.ts";

describe("web app serving", () => {
  it("serves the built web app next to the API", async () => {
    const dir = await mkdtemp(join(tmpdir(), "tidewall-web-"));
    await writeFile(join(dir, "index.html"), "<!doctype html><title>tidewall</title>");
    const app = await buildApp({ ...defaultLimits, store: new FileLogStore(dir), webRoot: dir });
    try {
      const page = await app.inject("/");
      expect(page.statusCode).toBe(200);
      expect(page.body).toContain("<title>tidewall</title>");
      expect((await app.inject("/api/health")).json()).toMatchObject({ status: "ok" });
    } finally {
      await app.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { localFga } from "./local-fga";

// `sst dev`'s `Fga` link, and so Isolation's, is built from the keys file
// `npm run fga:dev` writes (ADR 0039).
describe("localFga", () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "local-fga-"));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  function writeKeysFile() {
    fs.writeFileSync(
      path.join(root, ".fga-keys.json"),
      JSON.stringify({
        apiUrl: "http://localhost:8089",
        stores: {
          dev: { storeId: "dev-store", modelId: "dev-model" },
          e2e: { storeId: "e2e-store", modelId: "e2e-model" },
        },
      }),
    );
  }

  // The local OpenFGA needs no credentials, so the reader has none.
  it("links the dev store, at the local API, with no reader credentials", () => {
    writeKeysFile();

    expect(localFga(root)).toEqual({
      apiUrl: "http://localhost:8089",
      storeId: "dev-store",
      modelId: "dev-model",
    });
  });

  it("links another store, such as e2e's", () => {
    writeKeysFile();

    expect(localFga(root, "e2e")).toMatchObject({
      storeId: "e2e-store",
      modelId: "e2e-model",
    });
  });

  it("stops, saying to run fga:dev, without the keys file", () => {
    expect(() => localFga(root)).toThrow("npm run fga:dev");
  });
});

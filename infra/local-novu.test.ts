import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { localNovu } from "./local-novu";

// `sst dev`'s `Novu` link is built from the keys file `npm run novu:dev`
// writes, as `<App>Database` is built from the local container's values.
describe("localNovu", () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "local-novu-"));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  function writeKeysFile() {
    fs.writeFileSync(
      path.join(root, ".novu-keys.json"),
      JSON.stringify({
        apiUrl: "http://localhost:3000",
        socketUrl: "http://localhost:3002",
        organisations: {
          dev: { secretKey: "dev-secret", applicationIdentifier: "dev-app" },
          e2e: { secretKey: "e2e-secret", applicationIdentifier: "e2e-app" },
        },
      }),
    );
  }

  // The local Novu sends every email to Mailpit (ADR 0032).
  it("links the dev organisation, at the local URLs, sending email", () => {
    writeKeysFile();

    expect(localNovu(root)).toEqual({
      secretKey: "dev-secret",
      applicationIdentifier: "dev-app",
      apiUrl: "http://localhost:3000",
      socketUrl: "http://localhost:3002",
      email: true,
    });
  });

  it("links another organisation, such as e2e's", () => {
    writeKeysFile();

    expect(localNovu(root, "e2e")).toMatchObject({
      secretKey: "e2e-secret",
      applicationIdentifier: "e2e-app",
    });
  });

  it("stops, saying to run novu:dev, without the keys file", () => {
    expect(() => localNovu(root)).toThrow("npm run novu:dev");
  });
});

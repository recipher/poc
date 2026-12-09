import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { deployedFgaLink, localFgaLink } from "./fga-link";

describe("localFgaLink", () => {
  const roots: string[] = [];

  /** A platform checkout holding `keys` as its `.fga-keys.json`, if given. */
  function platformRoot(keys?: object) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "holidays-fga-"));
    roots.push(root);
    if (keys) {
      fs.writeFileSync(path.join(root, ".fga-keys.json"), JSON.stringify(keys));
    }
    return root;
  }

  afterEach(() => {
    for (const root of roots.splice(0)) {
      fs.rmSync(root, { recursive: true });
    }
  });

  it("asks the local OpenFGA's dev store, from the platform's keys file, with no credentials", () => {
    const root = platformRoot({
      apiUrl: "http://localhost:8089",
      stores: {
        dev: { storeId: "01DEV", modelId: "01DEVMODEL" },
        e2e: { storeId: "01E2E", modelId: "01E2EMODEL" },
      },
    });

    expect(localFgaLink(root)).toEqual({
      apiUrl: "http://localhost:8089",
      storeId: "01DEV",
      modelId: "01DEVMODEL",
    });
  });

  it("says to run the platform's fga:dev when there's no keys file", () => {
    const root = platformRoot();

    expect(() => localFgaLink(root)).toThrow(
      `The platform's local OpenFGA has no keys file (${path.join(root, ".fga-keys.json")}): run \`npm run fga:dev\` (or \`npm run dev\`) in the platform's checkout first.`,
    );
  });
});

describe("deployedFgaLink", () => {
  it("asks the platform's store, under its pinned model, as the holidays client", () => {
    expect(
      deployedFgaLink({
        platform: {
          apiUrl: "https://api.eu1.fga.dev",
          issuer: "auth.fga.dev",
          storeId: "01STORE",
          modelId: "01MODEL",
        },
        clientId: "holidays-id",
        clientSecret: "holidays-secret",
      }),
    ).toEqual({
      apiUrl: "https://api.eu1.fga.dev",
      storeId: "01STORE",
      modelId: "01MODEL",
      credentials: {
        issuer: "auth.fga.dev",
        clientId: "holidays-id",
        clientSecret: "holidays-secret",
      },
    });
  });
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { localAdministrators } from "./administrators.ts";

describe("localAdministrators", () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "fga-"));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("reads the comma-separated emails in .env's POC_ADMINISTRATORS", () => {
    fs.writeFileSync(
      path.join(root, ".env"),
      "POC_IMPERSONATE=x@example.com\nPOC_ADMINISTRATORS= ada@example.com, ,bob@example.com\n",
    );

    expect(localAdministrators({ root, env: {} })).toEqual([
      "ada@example.com",
      "bob@example.com",
    ]);
  });

  it("prefers the developer's own environment to .env", () => {
    fs.writeFileSync(
      path.join(root, ".env"),
      "POC_ADMINISTRATORS=ada@example.com\n",
    );

    expect(
      localAdministrators({
        root,
        env: { POC_ADMINISTRATORS: "cat@example.com" },
      }),
    ).toEqual(["cat@example.com"]);
  });

  it("is an empty list where the setting is there with no emails", () => {
    fs.writeFileSync(path.join(root, ".env"), "POC_ADMINISTRATORS=\n");

    expect(localAdministrators({ root, env: {} })).toEqual([]);
    expect(
      localAdministrators({ root, env: { POC_ADMINISTRATORS: "" } }),
    ).toEqual([]);
  });

  // A checkout with no .env (a second worktree, an agent's) shares the
  // `dev` store with the developer's own, and has no say in who its
  // Administrators are.
  it("is undefined without a .env or the setting, or with a .env that lacks it", () => {
    expect(localAdministrators({ root, env: {} })).toBeUndefined();

    fs.writeFileSync(
      path.join(root, ".env"),
      "POC_IMPERSONATE=x@example.com\n",
    );

    expect(localAdministrators({ root, env: {} })).toBeUndefined();
  });
});

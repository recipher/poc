import { execFileSync } from "node:child_process";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { isolated } from "./isolation.server";

const module = join(import.meta.dirname, "isolation.server.ts");

/**
 * What `isolated()` says in plain Node, as a Lambda bundled without Vite
 * runs it (Holidays' Sync, a sweep), with `POC_ISOLATED` set as given.
 */
function isolatedOutsideVite(env: Record<string, string> = {}) {
  return execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `const { isolated } = await import(${JSON.stringify(module)});
       process.stdout.write(String(isolated()));`,
    ],
    { env: { ...process.env, ...env }, encoding: "utf8" },
  );
}

describe("isolated", () => {
  it("is on a dev server with POC_ISOLATED=1 alone", () => {
    expect(isolated({ env: { POC_ISOLATED: "1" }, dev: true })).toBe(true);
    expect(isolated({ env: {}, dev: true })).toBe(false);
    expect(isolated({ env: { POC_ISOLATED: "1" }, dev: false })).toBe(false);
  });

  it("is off outside Vite, where there's no import.meta.env, rather than throwing", () => {
    expect(isolatedOutsideVite()).toBe("false");
    expect(isolatedOutsideVite({ POC_ISOLATED: "1" })).toBe("false");
  });
});

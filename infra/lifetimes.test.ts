import { describe, expect, it } from "vitest";

import { assistantDefaults } from "../packages/assistant/src/infra.ts";
import * as auth from "../packages/auth/src/core/lifetimes.ts";
import * as infra from "./lifetimes";

// @poc/auth can't import infra/, so it repeats these.
describe("@poc/auth's lifetimes", () => {
  it.each([
    "sessionCookieSeconds",
    "signOutRecordTtlSeconds",
    "impersonationRecordTtlSeconds",
  ] as const)("%s matches infra's", (name) => {
    expect(auth[name]).toBe(infra[name]);
  });
});

// @poc/auth can't depend on @poc/assistant either.
describe("@poc/auth's allowance for a reply", () => {
  it("matches how long the Assistant's reply may last", () => {
    expect(auth.replySeconds).toBe(assistantDefaults.timeoutMs / 1000);
  });
});

import { describe, expect, it } from "vitest";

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

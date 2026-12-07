import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { impersonationEnvironment, recordActions, writeActions } from "./infra";

// Only the Shell changes the records keyed by `sid`: it records sign-outs
// (ADR 0005) and starts and ends Impersonations (ADR 0015). Every App only
// checks them (#225), External Apps included.
describe("recordActions", () => {
  it("lets the Shell record sign-outs, and start and end Impersonations", () => {
    expect(recordActions("shell")).toEqual({
      SignOutRecord: ["dynamodb:GetItem", "dynamodb:PutItem"],
      ImpersonationRecord: [
        "dynamodb:GetItem",
        "dynamodb:PutItem",
        "dynamodb:DeleteItem",
      ],
    });
  });

  it.each([
    "home",
    "worker",
    "account",
    "access",
    "service",
    "inbox",
    "holidays",
  ])("lets %s only read both records", (app) => {
    expect(recordActions(app)).toEqual({
      SignOutRecord: ["dynamodb:GetItem"],
      ImpersonationRecord: ["dynamodb:GetItem"],
    });
  });
});

// What a writer link grants, and so whether a package gets one.
describe("writeActions", () => {
  it("gives the Shell writes on both records", () => {
    expect(writeActions("shell", "SignOutRecord")).toEqual([
      "dynamodb:PutItem",
    ]);
    expect(writeActions("shell", "ImpersonationRecord")).toEqual([
      "dynamodb:PutItem",
      "dynamodb:DeleteItem",
    ]);
  });

  it.each([
    "home",
    "worker",
    "account",
    "access",
    "service",
    "inbox",
    "holidays",
  ])("gives %s no writes", (app) => {
    expect(writeActions(app, "SignOutRecord")).toEqual([]);
    expect(writeActions(app, "ImpersonationRecord")).toEqual([]);
  });
});

// `POC_IMPERSONATE` (ADR 0015) for each package's environment, under
// `sst dev` only, from the developer's environment, else the project's `.env`.
describe("impersonationEnvironment", () => {
  function projectWithDotEnv(contents: string) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "poc-infra-"));
    fs.writeFileSync(path.join(root, ".env"), contents);
    return root;
  }

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("gives nothing outside dev", () => {
    vi.stubEnv("POC_IMPERSONATE", "bob@example.com");
    const root = projectWithDotEnv("POC_IMPERSONATE=carol@example.com\n");

    expect(impersonationEnvironment({ dev: false, root })).toEqual({});
  });

  it("reads .env from the given root", () => {
    vi.stubEnv("POC_IMPERSONATE", undefined);
    const root = projectWithDotEnv("POC_IMPERSONATE=carol@example.com\n");

    expect(impersonationEnvironment({ dev: true, root })).toEqual({
      POC_IMPERSONATE: "carol@example.com",
    });
  });

  it("prefers the environment over .env", () => {
    vi.stubEnv("POC_IMPERSONATE", "bob@example.com");
    const root = projectWithDotEnv("POC_IMPERSONATE=carol@example.com\n");

    expect(impersonationEnvironment({ dev: true, root })).toEqual({
      POC_IMPERSONATE: "bob@example.com",
    });
  });

  it("gives nothing in dev when neither sets it", () => {
    vi.stubEnv("POC_IMPERSONATE", undefined);
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "poc-infra-"));

    expect(impersonationEnvironment({ dev: true, root })).toEqual({});
  });
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  appContractParameter,
  checkContractFloor,
  impersonationEnvironment,
  platformParameters,
  publishedContractLevels,
  recordActions,
  writeActions,
} from "./infra";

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

// The SSM parameters the platform publishes and each External App reads
// (ADR 0025), and the Contract floor and levels (ADR 0024). Part of the
// Shell–App contract: renaming one goes by expand and contract.
describe("platformParameters", () => {
  it("names the platform's values under /poc/<stage>/platform", () => {
    expect(platformParameters("alice")).toEqual({
      Auth0: {
        domain: "/poc/alice/platform/auth0/domain",
        shellClientId: "/poc/alice/platform/auth0/shell-client-id",
      },
      SignOutRecord: { name: "/poc/alice/platform/sign-out-record/name" },
      ImpersonationRecord: {
        name: "/poc/alice/platform/impersonation-record/name",
      },
      ImpersonationLookup: {
        domain: "/poc/alice/platform/impersonation-lookup/domain",
        clientId: "/poc/alice/platform/impersonation-lookup/client-id",
        clientSecret: "/poc/alice/platform/impersonation-lookup/client-secret",
      },
      contract: "/poc/alice/platform/contract",
    });
  });
});

describe("appContractParameter", () => {
  it("names an External App's Contract level under /poc/<stage>/apps/<slug>", () => {
    expect(appContractParameter("qa", "holidays")).toBe(
      "/poc/qa/apps/holidays/contract",
    );
  });
});

// What the platform's deploy reads back from under `/poc/<stage>/apps`.
describe("publishedContractLevels", () => {
  it("reads each External App's level by its slug", () => {
    expect(
      publishedContractLevels("alice", [
        { name: "/poc/alice/apps/holidays/contract", value: "2" },
        { name: "/poc/alice/apps/rota/contract", value: "1" },
      ]),
    ).toEqual({ holidays: 2, rota: 1 });
  });

  it("ignores other parameters", () => {
    expect(
      publishedContractLevels("alice", [
        { name: "/poc/alice/apps/holidays/contract", value: "2" },
        { name: "/poc/alice/apps/holidays/other", value: "9" },
        { name: "/poc/bob/apps/rota/contract", value: "1" },
      ]),
    ).toEqual({ holidays: 2 });
  });
});

// The platform's deploy refuses to raise the floor past an External App's
// published level on its stage (ADR 0024).
describe("checkContractFloor", () => {
  it("allows any floor when no External App has published a level", () => {
    expect(() =>
      checkContractFloor({ floor: 5, current: 1, levels: {} }),
    ).not.toThrow();
  });

  it("allows a floor at or below every published level", () => {
    expect(() =>
      checkContractFloor({
        floor: 2,
        current: 1,
        levels: { holidays: 2, rota: 3 },
      }),
    ).not.toThrow();
  });

  it("refuses a floor above any published level, naming the External App", () => {
    const raise = () =>
      checkContractFloor({
        floor: 3,
        current: 2,
        levels: { holidays: 2, rota: 3 },
      });

    expect(raise).toThrow(
      "can't raise the Contract floor to 3: holidays is at 2. Re-vendor and deploy it first",
    );
  });

  it("allows keeping the current floor", () => {
    expect(() =>
      checkContractFloor({ floor: 2, current: 2, levels: { holidays: 1 } }),
    ).not.toThrow();
  });
});

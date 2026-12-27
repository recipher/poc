// @vitest-environment node
import type { CheckedCredential } from "@poc/auth/react-router.server";
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { fakeAsker } from "@poc/fga/testing";
import { credentialHeader } from "@poc/tools";
import { appServer } from "@poc/tools/react-router.testing";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { loader as rootLoader, middleware } from "../root";
import { action } from "./tool";
import { loader } from "./tools";

const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const jane = { id: "auth0|jane", name: "Jane", email: "jane@example.com" };

/** The one credential the Shell could have signed, here: Bob's. */
const bobs = "bob's";

// Holidays has no key to check a credential with here, so its check is
// stood in for `bobs` alone. Bob is no Administrator: he holds what every
// User does, the use of Holidays' Tools (ADR 0093), and may not view it.
vi.mock("../lib/auth.server", async (original) => {
  const { auth } = await original<typeof import("../lib/auth.server")>();
  return {
    auth: {
      ...auth,
      checkCredential: (credential: string): Promise<CheckedCredential> =>
        credential === bobs
          ? Promise.resolve({ kind: "user", sid: "sid-1", user: bob })
          : auth.checkCredential(credential),
    },
  };
});
vi.mock("../lib/db.server", async () => {
  const db = await testDb<DB>();
  return { holidaysDb: () => db };
});
vi.mock("../lib/fga.server", async (original) => ({
  ...(await original<typeof import("../lib/fga.server")>()),
  fga: { asker: () => fakeAsker({ "app:holidays": ["can_use_tools"] }) },
}));

const server = appServer({
  middleware,
  loader: rootLoader,
  list: loader,
  run: action,
});

/** A request to Holidays' server, behind its root's middleware. */
async function ask(path: string, init: RequestInit = {}) {
  const response = await server(
    new Request(`https://holidays.test${path}`, init),
  );
  return { status: response.status, text: await response.text() };
}

/** A request to one of Holidays' two tool endpoints, which answer JSON. */
async function askTools(path: string, init: RequestInit = {}) {
  const { status, text } = await ask(path, init);
  return { status, body: JSON.parse(text) as unknown };
}

const endpoints: [string, string, RequestInit][] = [
  ["the listing endpoint", "/tools", {}],
  [
    "the running endpoint",
    "/tools/find_holidays",
    {
      method: "POST",
      body: JSON.stringify({ input: { country: "CO", from: "2026-12-18" } }),
    },
  ],
  // As the router matches them: in any case, and percent-decoded.
  ["the listing endpoint in another case", "/Tools", {}],
  ["the listing endpoint, percent-encoded", "/%74ools", {}],
  [
    "the running endpoint in another case",
    "/TOOLS/find_holidays",
    { method: "POST", body: JSON.stringify({ input: {} }) },
  ],
];

describe.each(endpoints)("Holidays' Tools: %s", (_, path, init) => {
  it("refuses a request without the credential, a Session cookie or not, with no redirect to sign in", async () => {
    expect(await askTools(path, init)).toEqual({
      status: 401,
      body: { error: "credential" },
    });
    expect(
      await askTools(path, {
        ...init,
        headers: { Cookie: "poc_holidays=a-session; poc_holidays.0=its-chunk" },
      }),
    ).toEqual({ status: 401, body: { error: "credential" } });
  });

  it("refuses every credential while Holidays has no key to check one with", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      await askTools(path, {
        ...init,
        headers: { [credentialHeader]: "a.b.c" },
      }),
    ).toEqual({ status: 503, body: { error: "unavailable" } });
    expect(warn).toHaveBeenCalledWith(
      "holidays's Tools refused a credential: not-configured.",
    );
  });
});

describe("Holidays' Tools: a path under /tools that is neither endpoint's", () => {
  // HolidayAPI stopped the last Sync, which the root's loader tells every
  // page of: the year, why, who started it and when.
  beforeAll(async () => {
    const db = await testDb<DB>();
    const startedAt = new Date("2026-12-01T09:00:00Z");
    await db
      .insertInto("syncs")
      .values({
        id: newId(),
        year: 2031,
        startedBy: jane,
        startedAt,
        finishedAt: new Date(startedAt.getTime() + 60 * 1000),
        outcome: "failed",
        reason: "licence",
        countriesTotal: 249,
        failures: "[]",
      })
      .execute();
  });

  it("answers a User who isn't an Administrator at the two endpoints", async () => {
    expect(
      await askTools("/tools", { headers: { [credentialHeader]: bobs } }),
    ).toMatchObject({ status: 200, body: { tools: expect.any(Array) } });
  });

  it.each([
    "/tools/a/b",
    "/tools/find_holidays/extra",
    "/tools/find_holidays.data",
    "/tools.data",
  ])(
    "takes %s for a page's, where the credential is no Session: a User who isn't an Administrator gets nothing of the root's loader",
    async (path) => {
      const { status, text } = await ask(path, {
        headers: { [credentialHeader]: bobs },
      });
      // The pages' sign-in answered, which has no Auth0 to send anyone to
      // here.
      expect(text).toContain("Sign-in isn't configured");
      expect(text).not.toContain("licence");
      expect(text).not.toContain(jane.email);
      expect(text).not.toContain(bob.email);
      expect(status).toBe(500);
    },
  );
});

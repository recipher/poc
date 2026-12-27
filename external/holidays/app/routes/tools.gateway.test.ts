// @vitest-environment node
import { badGatewayCredentials } from "@poc/auth/testing";
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { fakeAsker } from "@poc/fga/testing";
import { credentialHeader } from "@poc/tools";
import { appServer } from "@poc/tools/react-router.testing";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { loader as rootLoader, middleware } from "../root";
import { action } from "./tool";
import { loader } from "./tools";

// The MCP gateway's credential (ADR 0101), checked by Holidays' own sign-in
// with the links a stage with the gateway gives it.
const gateway = await vi.hoisted(async () => {
  process.env.APP_URL = "https://holidays.test";
  process.env.SHELL_URL = "https://shell.test";
  const { gatewayStandIn } = await import("@poc/auth/testing");
  return gatewayStandIn("holidays");
});

vi.mock("sst", () => ({
  Resource: { ...gateway.links, HolidaysAuth: gateway.client },
}));
vi.mock("../lib/db.server", async () => {
  const db = await testDb<DB>();
  return { holidaysDb: () => db };
});
// Alice is an Administrator. Anyone else holds what every User does, the use
// of Holidays' Tools (ADR 0093), and may not view it.
vi.mock("../lib/fga.server", async (original) => ({
  ...(await original<typeof import("../lib/fga.server")>()),
  fga: {
    asker: (email: string) =>
      fakeAsker(
        email === "alice@example.com"
          ? { "app:holidays": ["can_view", "can_use_tools"] }
          : { "app:holidays": ["can_use_tools"] },
      ),
  },
}));

/** A User who isn't an Administrator. */
const bob = { sub: "auth0|bob", email: "bob@example.com" };

/** What `find_holidays` answers, as far as these tests read it. */
type Ran = { result: { holidays: Record<string, unknown>[] } };

const christmasId = newId();

beforeAll(async () => {
  vi.stubGlobal("fetch", gateway.fetch);
  const db = await testDb<DB>();
  const by = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
  await db
    .insertInto("holidays")
    .values({
      id: christmasId,
      country: "CO",
      year: 2026,
      date: "2026-12-25",
      name: "Christmas Day",
      createdBy: by,
      updatedBy: by,
    })
    .execute();
});
afterAll(() => vi.unstubAllGlobals());

const server = appServer({
  middleware,
  loader: rootLoader,
  list: loader,
  run: action,
});

/** A request to Holidays with a credential of the gateway's, if any. */
async function ask(path: string, credential?: string, init: RequestInit = {}) {
  const response = await server(
    new Request(`https://holidays.test${path}`, {
      ...init,
      headers: credential ? { [credentialHeader]: credential } : {},
    }),
  );
  return { status: response.status, text: await response.text() };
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
];

describe("Holidays' Tools, asked by the gateway", () => {
  it("are listed to the User the swapped token names", async () => {
    const { status, text } = await ask("/tools", await gateway.credential());

    expect(status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({
      tools: expect.arrayContaining([
        expect.objectContaining({ name: "find_holidays" }),
      ]),
    });
  });

  it("run for a User who isn't an Administrator, with no link to a Holiday's page", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const [, path, init] = endpoints[1];

    const { status, text } = await ask(
      path,
      await gateway.credential({ user: bob }),
      init,
    );

    expect(status).toBe(200);
    const { result } = JSON.parse(text) as Ran;
    expect(result.holidays).toEqual([
      expect.objectContaining({ name: "Christmas Day", date: "2026-12-25" }),
    ]);
    expect(result.holidays[0]).not.toHaveProperty("link");
    expect(log).toHaveBeenCalledWith(expect.stringContaining(bob.sub));
  });

  it("run for an Administrator, with a link to each Holiday's page", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const [, path, init] = endpoints[1];

    const { status, text } = await ask(path, await gateway.credential(), init);

    expect(status).toBe(200);
    expect((JSON.parse(text) as Ran).result.holidays).toEqual([
      expect.objectContaining({
        name: "Christmas Day",
        link: `/holidays/countries/co/2026/holidays/${christmasId}`,
      }),
    ]);
  });

  it.each(["propose", "do"])("are refused at a %s step", async (step) => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const [, path] = endpoints[1];
    const body = { input: {}, step, key: "01KEY", fingerprint: "any" };

    const { status, text } = await ask(path, await gateway.credential(), {
      method: "POST",
      body: JSON.stringify(body),
    });

    expect(status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({
      refusal: { reason: "invalid_call" },
    });
  });
});

describe.each(endpoints)("Holidays' Tools: %s", (_, path, init) => {
  it.each(badGatewayCredentials)(
    "refuses a credential of the gateway's %s",
    async (_, options) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const credential = await gateway.credential(options);

      expect(await ask(path, credential, init)).toEqual({
        status: 401,
        text: JSON.stringify({ error: "credential" }),
      });
      expect(warn).toHaveBeenCalledWith(
        expect.stringMatching(
          /^holidays's Tools refused a credential: (assertion|access-token)\.$/,
        ),
      );
    },
  );
});

describe("the gateway's credential anywhere else in Holidays", () => {
  it.each([
    "/",
    "/countries/co/2026",
    "/tools/a/b",
    "/tools.data",
    "/tools/find_holidays.data",
  ])(
    "changes nothing at %s, which answers as it does anyone signed out",
    async (path) => {
      const signedOut = await ask(path);

      expect(signedOut.text).toMatch(/Signing in|SingleFetchRedirect/);
      expect(await ask(path, await gateway.credential({ user: bob }))).toEqual(
        signedOut,
      );
      expect(await ask(path, await gateway.credential())).toEqual(signedOut);
    },
  );
});

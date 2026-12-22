// @vitest-environment node
import { badGatewayCredentials } from "@poc/auth/testing";
import { testDb } from "@poc/db/testing";
import { fakeAsker } from "@poc/fga/testing";
import { credentialHeader } from "@poc/tools";
import { appServer } from "@poc/tools/react-router.testing";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { loader as rootLoader, middleware } from "../root";
import { action } from "./tool";
import { loader } from "./tools";

// The MCP gateway's credential (ADR 0101), checked by Time's own sign-in
// with the links a stage with the gateway gives it.
const gateway = await vi.hoisted(async () => {
  process.env.APP_URL = "https://time.test";
  process.env.SHELL_URL = "https://shell.test";
  const { gatewayStandIn } = await import("@poc/auth/testing");
  return gatewayStandIn("time");
});

/** A seeded Worker, who signs in with their own email. */
const sanne = seededWorkers.find(({ name }) => name === "Sanne Visser")!;

vi.mock("sst", () => ({
  Resource: { ...gateway.links, TimeAuth: gateway.client },
}));
vi.mock("../lib/db.server", async () => {
  const db = await testDb<DB>();
  return { timeDb: () => db };
});
// Alice and Sanne may view Time and use its Tools, and Sanne owns her Worker.
vi.mock("../lib/fga.server", async (original) => ({
  ...(await original<typeof import("../lib/fga.server")>()),
  timeAsker: (email: string) =>
    fakeAsker({
      ...(["alice@example.com", sanne.email].includes(email) && {
        "app:time": ["can_view", "can_use_tools"],
      }),
      ...(email === sanne.email && {
        [`worker:${sanne.id}`]: ["can_view", "owner"],
      }),
    }),
}));

beforeAll(() => vi.stubGlobal("fetch", gateway.fetch));
afterAll(() => vi.unstubAllGlobals());

const server = appServer({
  middleware,
  loader: rootLoader,
  list: loader,
  run: action,
});

/** A request to Time with a credential of the gateway's, if any. */
async function ask(path: string, credential?: string, init: RequestInit = {}) {
  const response = await server(
    new Request(`https://time.test${path}`, {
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
    "/tools/get_my_time_off",
    { method: "POST", body: JSON.stringify({ input: {} }) },
  ],
];

describe("Time's Tools, asked by the gateway", () => {
  it("are listed to the User the swapped token names", async () => {
    const { status, text } = await ask("/tools", await gateway.credential());

    expect(status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({
      tools: expect.arrayContaining([
        expect.objectContaining({ name: "get_my_time_off" }),
      ]),
    });
  });

  it("run as the User the swapped token names", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const [, path, init] = endpoints[1];

    const credential = await gateway.credential({
      user: { sub: "auth0|sanne", email: sanne.email },
    });

    const { status, text } = await ask(path, credential, init);

    expect(status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({
      result: { link: expect.stringMatching(/^\/time\/my-time-off/) },
    });
    expect(log).toHaveBeenCalledWith(expect.stringContaining("auth0|sanne"));
  });

  it.each(endpoints)(
    "are refused at %s to a User who may not use them",
    async (_, path, init) => {
      const credential = await gateway.credential({
        user: { sub: "auth0|bob", email: "bob@example.com" },
      });

      expect(await ask(path, credential, init)).toEqual({
        status: 403,
        text: JSON.stringify({ error: "not_permitted" }),
      });
    },
  );
});

describe.each(endpoints)("Time's Tools: %s", (_, path, init) => {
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
          /^time's Tools refused a credential: (assertion|access-token)\.$/,
        ),
      );
    },
  );
});

describe("the gateway's credential anywhere else in Time", () => {
  it.each(["/", "/tools/a/b", "/tools.data", "/tools/get_my_time_off.data"])(
    "changes nothing at %s, which answers as it does anyone signed out",
    async (path) => {
      const signedOut = await ask(path);

      expect(signedOut.text).toMatch(/Signing in|SingleFetchRedirect/);
      expect(await ask(path, await gateway.credential())).toEqual(signedOut);
    },
  );
});

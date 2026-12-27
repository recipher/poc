// @vitest-environment node
import { badGatewayCredentials } from "@poc/auth/testing";
import { testDb } from "@poc/db/testing";
import { fakeAsker } from "@poc/fga/testing";
import { credentialHeader } from "@poc/tools";
import { appServer } from "@poc/tools/react-router.testing";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { toolFixtures } from "../test/tool-fixtures.ts";
import { loader as rootLoader, middleware } from "../root";
import { action } from "./tool";
import { loader } from "./tools";

// The MCP gateway's credential (ADR 0101), checked by Time's own sign-in
// with the links a stage with the gateway gives it.
const gateway = await vi.hoisted(async () => {
  process.env.APP_URL = "https://time.test";
  process.env.SHELL_URL = "https://shell.test";
  // A Monday, so the Leave asked for below is always still to come.
  process.env.TIME_TODAY = "2026-06-15";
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
  fga: {
    asker: (email: string) =>
      fakeAsker({
        ...(["alice@example.com", sanne.email].includes(email) && {
          "app:time": ["can_view", "can_use_tools"],
        }),
        ...(email === sanne.email && {
          [`worker:${sanne.id}`]: ["can_view", "owner"],
        }),
      }),
  },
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

/** The gateway's credential for Sanne, who has Leave of her own to request. */
const sannesCredential = () =>
  gateway.credential({ user: { sub: "auth0|sanne", email: sanne.email } });

/** How many rows a request for Leave would add to, in each table it writes. */
async function written() {
  const db = await testDb<DB>({ owner: true });
  const rows = async (table: "timeOff" | "history" | "outbox" | "toolKeys") =>
    (
      await db
        .selectFrom(table)
        .select(({ fn }) => fn.countAll().as("rows"))
        .executeTakeFirstOrThrow()
    ).rows;
  return {
    timeOff: await rows("timeOff"),
    history: await rows("history"),
    outbox: await rows("outbox"),
    toolKeys: await rows("toolKeys"),
  };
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

    const { status, text } = await ask(path, await sannesCredential(), init);

    expect(status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({
      result: { link: expect.stringMatching(/^\/time\/my-time-off/) },
    });
    expect(log).toHaveBeenCalledWith(expect.stringContaining("auth0|sanne"));
  });

  it.each(["propose", "do"])("are refused at a %s step", async (step) => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const [, path] = endpoints[1];
    const body = { input: {}, step, key: "01KEY", fingerprint: "any" };

    const { status, text } = await ask(path, await sannesCredential(), {
      method: "POST",
      body: JSON.stringify(body),
    });

    expect(status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({
      refusal: { reason: "invalid_call" },
    });
  });

  it("never request Leave: request_leave is refused at propose, at do and with no step, and nothing is requested", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const { offerTypes, toolsForOwner } = await toolFixtures();
    const { annual } = await offerTypes();
    const input = {
      typeId: annual.id,
      firstDay: "2026-07-06",
      lastDay: "2026-07-07",
    };
    // Time would propose this very Leave to Sanne, with this fingerprint, so
    // only the credential stands in its way.
    const proposed = await toolsForOwner(sanne, "2026-06-15").run(
      "request_leave",
      input,
      { step: "propose" },
    );
    if (!("proposal" in proposed)) {
      throw new Error(`Answered ${JSON.stringify(proposed)}`);
    }
    const { fingerprint } = proposed.proposal;
    const before = await written();

    for (const step of [
      { step: "propose" },
      { step: "do", key: "01KH0000000000000000KEY001", fingerprint },
      {},
    ]) {
      const { status, text } = await ask(
        "/tools/request_leave",
        await sannesCredential(),
        { method: "POST", body: JSON.stringify({ input, ...step }) },
      );

      expect({ step, status, answer: JSON.parse(text) }).toEqual({
        step,
        status: 200,
        answer: {
          refusal: {
            reason: "invalid_call",
            message: "This caller can only run tools that read.",
          },
        },
      });
    }

    expect(await written()).toEqual(before);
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

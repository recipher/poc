// @vitest-environment node
import { badGatewayCredentials } from "@poc/auth/testing";
import { testDb } from "@poc/db/testing";
import { fakeAsker } from "@poc/fga/testing";
import { credentialHeader } from "@poc/tools";
import { appServer } from "@poc/tools/react-router.testing";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { recordUse } from "../data/people.server";
import { loader as rootLoader, middleware } from "../root";
import { action } from "./tool";
import { loader } from "./tools";

// The MCP gateway's credential (ADR 0101), checked by Files' own sign-in
// with the links a stage with the gateway gives it.
const gateway = await vi.hoisted(async () => {
  process.env.APP_URL = "https://files.test";
  process.env.SHELL_URL = "https://shell.test";
  const { gatewayStandIn } = await import("@poc/auth/testing");
  return gatewayStandIn("files");
});

vi.mock("sst", () => ({
  Resource: { ...gateway.links, FilesAuth: gateway.client },
}));
vi.mock("../lib/db.server", async () => {
  const db = await testDb<DB>();
  return { filesDb: () => db, filesErasureDb: () => db };
});
// Alice alone may view Files and use its Tools.
vi.mock("../lib/fga.server", async (original) => ({
  ...(await original<typeof import("../lib/fga.server")>()),
  fga: {
    asker: (email: string) =>
      fakeAsker(
        email === "alice@example.com"
          ? { "app:files": ["can_view", "can_use_tools"] }
          : {},
      ),
  },
}));

beforeAll(() => vi.stubGlobal("fetch", gateway.fetch));
afterAll(() => vi.unstubAllGlobals());
vi.mock("../lib/publisher.server", async () => {
  const { memoryPublisher } = await import("@poc/events/server");
  return { publisher: memoryPublisher() };
});

const server = appServer({
  middleware,
  loader: rootLoader,
  list: loader,
  run: action,
});

/** A request to Files with a credential of the gateway's, if any. */
async function ask(path: string, credential?: string, init: RequestInit = {}) {
  const response = await server(
    new Request(`https://files.test${path}`, {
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
    "/tools/find_transfers",
    { method: "POST", body: JSON.stringify({ input: {} }) },
  ],
];

describe("Files' Tools, asked by the gateway", () => {
  it("are listed to the User the swapped token names", async () => {
    const { status, text } = await ask("/tools", await gateway.credential());

    expect(status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({
      tools: expect.arrayContaining([
        expect.objectContaining({ name: "find_transfers" }),
      ]),
    });
  });

  it("run as the User the swapped token names", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const [, path, init] = endpoints[1];

    const { status, text } = await ask(path, await gateway.credential(), init);

    expect(status).toBe(200);
    expect(JSON.parse(text)).toHaveProperty("result");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("auth0|alice"));
  });

  it("leave the User's name as Files has it, which their credential doesn't say", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const { filesDb } = await import("../lib/db.server");
    const alice = {
      id: "auth0|alice",
      name: "Alice Adams",
      email: "alice@example.com",
    };
    await recordUse(filesDb(), alice);
    const [, path, init] = endpoints[1];

    const { status } = await ask(path, await gateway.credential(), init);

    expect(status).toBe(200);
    expect(
      await filesDb()
        .selectFrom("people")
        .select(["id", "name", "email"])
        .execute(),
    ).toEqual([alice]);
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

describe.each(endpoints)("Files' Tools: %s", (_, path, init) => {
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
          /^files's Tools refused a credential: (assertion|access-token)\.$/,
        ),
      );
    },
  );
});

describe("the gateway's credential anywhere else in Files", () => {
  it.each(["/", "/tools/a/b", "/tools.data", "/tools/find_transfers.data"])(
    "changes nothing at %s, which answers as it does anyone signed out",
    async (path) => {
      const signedOut = await ask(path);

      expect(signedOut.text).toMatch(/Signing in|SingleFetchRedirect/);
      expect(await ask(path, await gateway.credential())).toEqual(signedOut);
    },
  );
});

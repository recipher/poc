// @vitest-environment node
import type { CheckedCredential } from "@poc/auth/react-router.server";
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { type FakeAsker, fakeAsker } from "@poc/fga/testing";
import { credentialHeader } from "@poc/tools";
import { alice } from "@poc/tools/testing";
import { createStaticHandler, RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server.ts";
import { regularCycleOf } from "../lib/schedules/schedule-keys.ts";
import { addSchedulablePayGroup, holdCountryYears } from "../test/schedules.ts";

const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };

// Entities has no key to check a credential with here, so each check is
// stood in for: Home's for Alice, an Administrator, and Bob, who may view
// Entities but isn't one, and the Shell's for Alice.
vi.mock("../lib/auth.server", async (original) => {
  const { auth } = await original<typeof import("../lib/auth.server")>();
  const refused: CheckedCredential = { kind: "refused", reason: "assertion" };
  const check =
    (users: Record<string, typeof alice>) =>
    async (credential: string): Promise<CheckedCredential> => {
      if (credential === "unchecked") {
        return { kind: "refused", reason: "unavailable" };
      }
      const user = users[credential];
      return user ? { kind: "user", sid: "sid-1", user } : refused;
    };
  return {
    auth: {
      ...auth,
      checkCredential: check({ "shell's alice": alice }),
      checkHomeCredential: check({ "home's alice": alice, "home's bob": bob }),
    },
  };
});

const { db } = vi.hoisted(() => ({ db: { current: undefined as unknown } }));
vi.mock("../lib/db.server", () => ({ entitiesDb: () => db.current }));

const fga = vi.hoisted(() => ({ unavailable: false }));
vi.mock("../lib/fga.server", async (original) => ({
  ...(await original<typeof import("../lib/fga.server")>()),
  fga: {
    asker: (email: string): FakeAsker =>
      fakeAsker(
        {
          "app:entities": ["can_view", "can_use_tools"],
          ...(email === alice.email && { "platform:poc": ["administrator"] }),
        },
        fga,
      ),
  },
}));

const entitiesDatabase = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
db.current = entitiesDatabase;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  fga.unavailable = false;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Asks Entities' server for `path`, behind its root's middleware. */
async function ask(path: string, credential?: string) {
  const [root, home, tools] = await Promise.all([
    import("../root"),
    import("./home-summary"),
    import("./tools"),
  ]);
  const { queryRoute } = createStaticHandler([
    {
      id: "root",
      path: "/",
      middleware: root.middleware as never,
      children: [
        { id: "home", path: "home", loader: home.loader as never },
        { id: "tools", path: "tools", loader: tools.loader as never },
      ],
    },
  ]);
  const request = new Request(`https://entities.test${path}`, {
    headers: credential ? { [credentialHeader]: credential } : {},
  });
  const response = (await queryRoute(request, {
    requestContext: new RouterContextProvider(),
    generateMiddlewareResponse: (query) => query(request),
  })) as Response;
  return {
    status: response.status,
    headers: response.headers,
    body: (await response.json()) as unknown,
  };
}

describe("GET /home", () => {
  it("gives an Administrator the Drafts awaiting approval, and how many are Out of date", async () => {
    // Only these Drafts: the seed's go.
    await owner.deleteFrom("schedules").where("state", "=", "draft").execute();
    const data = createEntitiesData(
      entitiesDatabase,
      alice,
      memoryPublisher<EntitiesEvent>(),
    );
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "FR");
    await holdCountryYears(owner, "FR", { 2026: {}, 2027: {} });
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-02-01",
    });
    await holdCountryYears(owner, "FR", { 2027: { Janvier: "2027-01-29" } }, 2);

    const { status, headers, body } = await ask("/home", "home's alice");

    expect(status).toBe(200);
    expect(headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({ draftSchedules: { drafts: 3, outOfDate: 1 } });
  });

  it.each([
    ["none", undefined],
    ["one that isn't valid", "forged"],
    ["the Shell's", "shell's alice"],
  ])("answers 401 to a credential that is %s", async (_, credential) => {
    expect(await ask("/home", credential)).toMatchObject({
      status: 401,
      body: { error: "credential" },
    });
  });

  it("answers 403 to anyone but an Administrator, though they may view Entities", async () => {
    expect(await ask("/home", "home's bob")).toMatchObject({
      status: 403,
      body: { error: "not_permitted" },
    });
  });

  it("answers 503, not marked as Maintenance, when FGA doesn't answer", async () => {
    fga.unavailable = true;
    const { status, body } = await ask("/home", "home's alice");
    expect({ status, body }).toEqual({
      status: 503,
      body: { error: "unavailable" },
    });
  });

  it("answers 503 when the credential can't be checked", async () => {
    const { status, body } = await ask("/home", "unchecked");
    expect({ status, body }).toEqual({
      status: 503,
      body: { error: "unavailable" },
    });
  });

  it("answers 401 to a request that reached it without the credential's check", async () => {
    const { loader } = await import("./home-summary");
    const response = await loader({
      request: new Request("https://entities.test/home"),
      context: new RouterContextProvider(),
    });
    expect(response.status).toBe(401);
  });
});

describe("Home's credential at Entities' Tools", () => {
  it("is refused, where the Shell's is taken", async () => {
    expect((await ask("/tools", "shell's alice")).status).toBe(200);
    expect(await ask("/tools", "home's alice")).toMatchObject({
      status: 401,
      body: { error: "credential" },
    });
  });
});

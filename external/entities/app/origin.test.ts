// @vitest-environment node
import { badOrigins, throughMiddleware } from "@poc/auth/react-router.testing";
import { testDb } from "@poc/db/testing";
import { platform } from "@poc/fga";
import { fakeAsker } from "@poc/fga/testing";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { DB } from "../db/types.ts";
import { auth } from "./lib/auth.server";
import { middleware } from "./root";
import { action } from "./routes/schedules-off-cycle";

// Entities' root middleware, with its own sign-in, run as React Router runs
// it, for the off-cycle route's action, by a signed-in User: only Entities' own pages
// may ask, and not another site's or the Shell's.

const url = "https://entities.test";
const standIn = await vi.hoisted(async () => {
  process.env.APP_URL = "https://entities.test";
  process.env.SHELL_URL = "https://shell.test";
  const { signInStandIn } = await import("@poc/auth/react-router.testing");
  return signInStandIn("entities");
});

vi.mock("sst", () => ({
  Resource: { ...standIn.links, EntitiesAuth: standIn.client },
}));
vi.mock("@poc/auth/react-router.server", async (original) =>
  standIn.adapter(
    await original<typeof import("@poc/auth/react-router.server")>(),
  ),
);
vi.mock("./lib/db.server", async () => {
  const db = await testDb<DB>();
  return { entitiesDb: () => db };
});
vi.mock("./lib/publisher.server", async () => {
  const { memoryPublisher } = await import("@poc/events/server");
  return { publisher: memoryPublisher() };
});
vi.mock("./lib/fga.server", async (original) => ({
  ...(await original<typeof import("./lib/fga.server")>()),
  fga: {
    asker: () =>
      fakeAsker({
        "app:entities": ["can_view"],
        [platform]: ["administrator"],
      }),
  },
}));

let cookie: string;
beforeAll(async () => {
  cookie = await standIn.signIn(auth, url);
});

/** The action's arguments, as React Router's generated types have them. */
type ActionArgs = Parameters<typeof action>[0];

/** A seeded Off-cycle that isn't Archived, and whether it is now. */
async function seededOffCycle() {
  const db = await testDb<DB>();
  const offCycle = await db
    .selectFrom("offCycles")
    .select(["id", "payGroupId"])
    .where("archived", "=", false)
    .orderBy("id")
    .executeTakeFirstOrThrow();
  return {
    ...offCycle,
    archived: async () =>
      (
        await db
          .selectFrom("offCycles")
          .select("archived")
          .where("id", "=", offCycle.id)
          .executeTakeFirstOrThrow()
      ).archived,
  };
}

/** Posts the form that Archives `offCycle` to its route, from `origin`. */
async function archive(
  offCycle: { id: string; payGroupId: string },
  origin: string | undefined,
) {
  const { id, payGroupId } = offCycle;
  const request = new Request(`${url}/schedules/${payGroupId}/off-cycle`, {
    method: "POST",
    headers: {
      "Sec-Fetch-Dest": "empty",
      Cookie: cookie,
      ...(origin && { Origin: origin }),
    },
    body: new URLSearchParams({ intent: "archive", offCycleId: id }),
  });
  return throughMiddleware(
    middleware,
    request,
    async (args) =>
      (await action({
        ...args,
        params: { payGroupId },
      } as unknown as ActionArgs)) as Response,
  );
}

describe("the off-cycle route", () => {
  it.each(badOrigins)(
    "answers 403 with %s Origin, and Archives nothing",
    async (_, origin) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const offCycle = await seededOffCycle();

      const { status } = await archive(offCycle, origin);

      expect(status).toBe(403);
      expect(await offCycle.archived()).toBe(false);
      expect(warn).toHaveBeenCalledOnce();
      warn.mockRestore();
    },
  );

  it("Archives the Off-cycle from Entities' own origin", async () => {
    const offCycle = await seededOffCycle();

    const { status } = await archive(offCycle, url);

    expect(status).toBe(302);
    expect(await offCycle.archived()).toBe(true);
  });
});

// @vitest-environment node
import { badOrigins, throughMiddleware } from "@poc/auth/react-router.testing";
import { testDb } from "@poc/db/testing";
import { fakeAsker } from "@poc/fga/testing";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { DB } from "../db/types.ts";
import { auth } from "./lib/auth.server";
import { middleware } from "./root";

// Holidays' root middleware, with its own sign-in, run as React Router runs
// it, for an action by a signed-in User: only Holidays' own pages
// may ask, and not another site's or the Shell's.

const url = "https://holidays.test";
const standIn = await vi.hoisted(async () => {
  process.env.APP_URL = "https://holidays.test";
  process.env.SHELL_URL = "https://shell.test";
  const { signInStandIn } = await import("@poc/auth/react-router.testing");
  return signInStandIn("holidays");
});

vi.mock("sst", () => ({
  Resource: { ...standIn.links, HolidaysAuth: standIn.client },
}));
vi.mock("@poc/auth/react-router.server", async (original) =>
  standIn.adapter(
    await original<typeof import("@poc/auth/react-router.server")>(),
  ),
);
vi.mock("./lib/db.server", async () => {
  const db = await testDb<DB>();
  return { holidaysDb: () => db };
});
vi.mock("./lib/fga.server", async (original) => ({
  ...(await original<typeof import("./lib/fga.server")>()),
  fga: { asker: () => fakeAsker({ "app:holidays": ["can_view"] }) },
}));

let cookie: string;
beforeAll(async () => {
  cookie = await standIn.signIn(auth, url);
});

/** Posts to an action of Holidays' from `origin`, saying whether it ran. */
async function post(origin: string | undefined) {
  const action = vi.fn(() => new Response("done"));
  const request = new Request(`${url}/working-weeks`, {
    method: "POST",
    headers: {
      "Sec-Fetch-Dest": "empty",
      Cookie: cookie,
      ...(origin && { Origin: origin }),
    },
    body: new URLSearchParams({ intent: "save" }),
  });
  const { status } = await throughMiddleware(middleware, request, action);
  return { status, ran: action.mock.calls.length > 0 };
}

describe("an action of Holidays'", () => {
  it("runs from Holidays' own origin", async () => {
    expect(await post(url)).toEqual({ status: 200, ran: true });
  });

  it.each(badOrigins)(
    "answers 403 with %s Origin, and doesn't run",
    async (_, origin) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(await post(origin)).toEqual({ status: 403, ran: false });
      expect(warn).toHaveBeenCalledOnce();
      warn.mockRestore();
    },
  );
});

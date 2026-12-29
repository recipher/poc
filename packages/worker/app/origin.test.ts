// @vitest-environment node
import { badOrigins, throughMiddleware } from "@poc/auth/react-router.testing";
import { fakeAsker } from "@poc/fga/testing";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { auth } from "./lib/auth.server";
import { middleware } from "./root";

// Worker's root middleware, with its own sign-in, run as React Router runs
// it, for an action by a signed-in User: only Worker's own pages may ask.

const url = "https://worker.test";
const standIn = await vi.hoisted(async () => {
  process.env.APP_URL = "https://worker.test";
  process.env.SHELL_URL = "https://shell.test";
  const { signInStandIn } = await import("@poc/auth/react-router.testing");
  return signInStandIn("worker");
});

vi.mock("sst", () => ({
  Resource: { ...standIn.links, WorkerAuth: standIn.client },
}));
vi.mock("@poc/auth/react-router.server", async (original) =>
  standIn.adapter(
    await original<typeof import("@poc/auth/react-router.server")>(),
  ),
);
vi.mock("./lib/db.server", () => ({ workerDb: () => ({}) }));
vi.mock("./lib/fga.server", async (original) => {
  const { fga } = await original<typeof import("./lib/fga.server")>();
  return {
    fga: { ...fga, asker: () => fakeAsker({ "app:worker": ["can_view"] }) },
  };
});

let cookie: string;
beforeAll(async () => {
  cookie = await standIn.signIn(auth, url);
});

/** Posts to an action of Worker's from `origin`, saying whether it ran. */
async function post(origin: string | undefined, host = url) {
  const action = vi.fn(() => new Response("done"));
  const request = new Request(`${host}/workers/new`, {
    method: "POST",
    headers: {
      "Sec-Fetch-Dest": "empty",
      Cookie: cookie,
      ...(origin && { Origin: origin }),
    },
    body: new URLSearchParams({ name: "Ada" }),
  });
  const { status } = await throughMiddleware(middleware, request, action);
  return { status, ran: action.mock.calls.length > 0 };
}

describe("an action of Worker's", () => {
  it("runs from Worker's own origin, though the server sees another host", async () => {
    expect(await post(url)).toEqual({ status: 200, ran: true });
    expect(await post(url, "https://lambda.internal")).toEqual({
      status: 200,
      ran: true,
    });
  });

  it.each(badOrigins)(
    "answers 403 with %s Origin, and doesn't run",
    async (_, origin) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(await post(origin)).toEqual({ status: 403, ran: false });
      expect(warn).toHaveBeenCalledWith(
        "Refused a POST: its Origin isn't this package's own",
      );
    },
  );
});

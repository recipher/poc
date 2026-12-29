// @vitest-environment node
import type { CheckedCredential } from "@poc/auth/react-router.server";
import { testDb } from "@poc/db/testing";
import { fakeAsker } from "@poc/fga/testing";
import { credentialHeader } from "@poc/tools";
import { appServer } from "@poc/tools/react-router.testing";
import { alice } from "@poc/tools/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server.ts";
import { timeDb } from "../lib/db.server";
import { noCarryOver } from "../lib/policies.ts";
import { loader as rootLoader, middleware } from "../root";
import { action } from "./tool";
import { loader } from "./tools";
import { setUpDay } from "../test/set-up-day.ts";

/** A credential the Shell could have signed, here: Alice's. */
const alices = "alice's";

/**
 * The other: one the Shell signs while Alice impersonates Sanne Visser,
 * who owns her own Worker. It names Sanne as its User.
 */
const impersonating = "alice's, as sanne";
const sannesWorker = seededWorkers.find(({ name }) => name === "Sanne Visser")!;
const sanne = {
  id: "auth0|sanne",
  name: sannesWorker.name,
  email: sannesWorker.email,
};

// Time has no key to check a credential with here, so its check is stood
// in for `alices` alone, and Alice may view Time and use its Tools.
vi.mock("../lib/auth.server", async (original) => {
  const { auth } = await original<typeof import("../lib/auth.server")>();
  return {
    auth: {
      ...auth,
      checkCredential: (credential: string): Promise<CheckedCredential> =>
        credential === alices
          ? Promise.resolve({ kind: "user", sid: "sid-1", user: alice })
          : credential === impersonating
            ? Promise.resolve({
                kind: "user",
                sid: "sid-1",
                user: sanne,
                impersonator: alice,
              })
            : auth.checkCredential(credential),
    },
  };
});
vi.mock("../lib/db.server", async () => {
  const db = await testDb<DB>();
  return { timeDb: () => db };
});
vi.mock("../lib/fga.server", async (original) => ({
  ...(await original<typeof import("../lib/fga.server")>()),
  fga: {
    asker: (email: string) =>
      fakeAsker({
        "app:time": ["can_view", "can_use_tools"],
        ...(email === sanne.email && {
          [`worker:${sannesWorker.id}`]: ["can_view", "owner"],
        }),
      }),
  },
}));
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

/** A request to Time's server, behind its root's middleware. */
async function ask(path: string, init: RequestInit = {}) {
  const response = await server(new Request(`https://time.test${path}`, init));
  return { status: response.status, text: await response.text() };
}

/** A request to one of Time's two tool endpoints, which answer JSON. */
async function askTools(path: string, init: RequestInit = {}) {
  const { status, text } = await ask(path, init);
  return { status, body: JSON.parse(text) as unknown };
}

const endpoints: [string, string, RequestInit][] = [
  ["the listing endpoint", "/tools", {}],
  [
    "the running endpoint",
    "/tools/get_my_time_off",
    { method: "POST", body: JSON.stringify({ input: {} }) },
  ],
  // As the router matches them: in any case, and percent-decoded.
  ["the listing endpoint in another case", "/Tools", {}],
  ["the listing endpoint, percent-encoded", "/%74ools", {}],
  [
    "the running endpoint in another case",
    "/TOOLS/get_my_time_off",
    { method: "POST", body: JSON.stringify({ input: {} }) },
  ],
];

describe.each(endpoints)("Time's Tools: %s", (_, path, init) => {
  it("refuses a request without the credential, a Session cookie or not, with no redirect to sign in", async () => {
    expect(await askTools(path, init)).toEqual({
      status: 401,
      body: { error: "credential" },
    });
    expect(
      await askTools(path, {
        ...init,
        headers: { Cookie: "poc_time=a-session; poc_time.0=its-chunk" },
      }),
    ).toEqual({ status: 401, body: { error: "credential" } });
  });

  it("refuses every credential while Time has no key to check one with", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      await askTools(path, {
        ...init,
        headers: { [credentialHeader]: "a.b.c" },
      }),
    ).toEqual({ status: 503, body: { error: "unavailable" } });
    expect(warn).toHaveBeenCalledWith(
      "time's Tools refused a credential: not-configured.",
    );
  });
});

describe("Time's Tools: a path under /tools that is neither endpoint's", () => {
  it("answers the credential at the two endpoints", async () => {
    expect(
      await askTools("/tools", { headers: { [credentialHeader]: alices } }),
    ).toMatchObject({ status: 200, body: { tools: expect.any(Array) } });
  });

  it.each<[string, RequestInit]>([
    ["/tools/a/b", {}],
    ["/tools/get_my_time_off/extra", {}],
    ["/tools/get_my_time_off.data", {}],
    ["/tools.data", {}],
    [
      "/tools/request_leave.data, posted",
      {
        method: "POST",
        headers: { Origin: "https://time.test" },
        body: JSON.stringify({ input: {}, step: "propose" }),
      },
    ],
  ])(
    "takes %s for a page's, where the credential is no Session: nothing of the root's loader is answered",
    async (path, init) => {
      const { status, text } = await ask(path.replace(", posted", ""), {
        ...init,
        headers: { ...init.headers, [credentialHeader]: alices },
      });
      // The pages' sign-in answered, which has no Auth0 to send anyone to
      // here.
      expect(text).toContain("Sign-in isn't configured");
      expect(text).not.toContain(alice.email);
      expect(status).toBe(500);
    },
  );
});

describe("Time's Tools: request_leave during an Impersonation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** A call to `request_leave` with the credential signed for the Impersonation. */
  const call = (body: object) =>
    askTools("/tools/request_leave", {
      method: "POST",
      headers: { [credentialHeader]: impersonating },
      body: JSON.stringify(body),
    });

  it("asks for the Impersonated User's Leave as them, as My time off's form does for an Impersonator: the Author is the Impersonated User", async () => {
    const policies = createPoliciesData(timeDb(), alice, {
      publish: async () => {},
    });
    const annual = await policies.addType({
      name: "Annual leave",
      family: "leave",
    });
    if (!annual.ok) throw new Error("Refused");
    await policies.setPolicyType(
      (await policies.defaultPolicy()).id,
      annual.value.id,
      {
        approval: true,
        backdating: "none",
        counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
      },
      setUpDay,
    );
    // The root's middleware reads today itself: a dev server's, as a
    // test's is, takes it from TIME_TODAY. Monday 15 June 2026, and a week
    // of Working days a fortnight on.
    vi.stubEnv("TIME_TODAY", "2026-06-15");
    const input = {
      typeId: annual.value.id,
      firstDay: "2026-06-29",
      lastDay: "2026-07-03",
    };

    const proposed = await call({ input, step: "propose" });
    expect(proposed).toMatchObject({
      status: 200,
      body: { proposal: { action: "Request Leave" } },
    });
    const { fingerprint } = (
      proposed.body as { proposal: { fingerprint: string } }
    ).proposal;
    expect(
      await call({
        input,
        step: "do",
        key: "01KH0000000000000000KEY001",
        fingerprint,
      }),
    ).toMatchObject({
      status: 200,
      body: { result: { link: expect.any(String) } },
    });

    const added = await timeDb()
      .selectFrom("timeOff")
      .select(["workerId", "createdBy", "updatedBy"])
      .execute();
    expect(added).toEqual([
      { workerId: sannesWorker.id, createdBy: sanne, updatedBy: sanne },
    ]);
    const keys = await timeDb()
      .selectFrom("toolKeys")
      .select("userSub")
      .execute();
    expect(keys).toEqual([{ userSub: sanne.id }]);
  });
});

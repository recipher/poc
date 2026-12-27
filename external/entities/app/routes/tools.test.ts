// @vitest-environment node
import type { CheckedCredential } from "@poc/auth/react-router.server";
import { testDb } from "@poc/db/testing";
import { fakeAsker } from "@poc/fga/testing";
import { credentialHeader } from "@poc/tools";
import { appServer } from "@poc/tools/react-router.testing";
import { alice } from "@poc/tools/testing";
import { describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { loader as rootLoader, middleware } from "../root";
import { action } from "./tool";
import { loader } from "./tools";

/** The one credential the Shell could have signed, here: Alice's. */
const alices = "alice's";

// Entities has no key to check a credential with here, so its check is
// stood in for `alices` alone, and Alice may view Entities and use its
// Tools.
vi.mock("../lib/auth.server", async (original) => {
  const { auth } = await original<typeof import("../lib/auth.server")>();
  return {
    auth: {
      ...auth,
      checkCredential: (credential: string): Promise<CheckedCredential> =>
        credential === alices
          ? Promise.resolve({ kind: "user", sid: "sid-1", user: alice })
          : auth.checkCredential(credential),
    },
  };
});
vi.mock("../lib/db.server", async () => {
  const db = await testDb<DB>();
  return { entitiesDb: () => db };
});
vi.mock("../lib/fga.server", async (original) => ({
  ...(await original<typeof import("../lib/fga.server")>()),
  fga: {
    asker: () => fakeAsker({ "app:entities": ["can_view", "can_use_tools"] }),
  },
}));

const server = appServer({
  middleware,
  loader: rootLoader,
  list: loader,
  run: action,
});

/** A request to Entities' server, behind its root's middleware. */
async function ask(path: string, init: RequestInit = {}) {
  const response = await server(
    new Request(`https://entities.test${path}`, init),
  );
  return { status: response.status, text: await response.text() };
}

/** A request to one of Entities' two tool endpoints, which answer JSON. */
async function askTools(path: string, init: RequestInit = {}) {
  const { status, text } = await ask(path, init);
  return { status, body: JSON.parse(text) as unknown };
}

const endpoints: [string, string, RequestInit][] = [
  ["the listing endpoint", "/tools", {}],
  [
    "the running endpoint",
    "/tools/find_legal_entities",
    { method: "POST", body: JSON.stringify({ input: {} }) },
  ],
  // As the router matches them: in any case, and percent-decoded.
  ["the listing endpoint in another case", "/Tools", {}],
  ["the listing endpoint, percent-encoded", "/%74ools", {}],
  [
    "the running endpoint in another case",
    "/TOOLS/find_legal_entities",
    { method: "POST", body: JSON.stringify({ input: {} }) },
  ],
];

describe.each(endpoints)("Entities' Tools: %s", (_, path, init) => {
  it("refuses a request without the credential, a Session cookie or not, with no redirect to sign in", async () => {
    expect(await askTools(path, init)).toEqual({
      status: 401,
      body: { error: "credential" },
    });
    expect(
      await askTools(path, {
        ...init,
        headers: { Cookie: "poc_entities=a-session; poc_entities.0=its-chunk" },
      }),
    ).toEqual({ status: 401, body: { error: "credential" } });
  });

  it("refuses every credential while Entities has no key to check one with", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      await askTools(path, {
        ...init,
        headers: { [credentialHeader]: "a.b.c" },
      }),
    ).toEqual({ status: 503, body: { error: "unavailable" } });
    expect(warn).toHaveBeenCalledWith(
      "entities's Tools refused a credential: not-configured.",
    );
  });
});

describe("Entities' Tools: a path under /tools that is neither endpoint's", () => {
  it("answers the credential at the two endpoints", async () => {
    expect(
      await askTools("/tools", { headers: { [credentialHeader]: alices } }),
    ).toMatchObject({ status: 200, body: { tools: expect.any(Array) } });
  });

  it.each<[string, RequestInit]>([
    ["/tools/a/b", {}],
    ["/tools/find_legal_entities/extra", {}],
    ["/tools/find_legal_entities.data", {}],
    ["/tools.data", {}],
    [
      "/tools/find_legal_entities.data, posted",
      {
        method: "POST",
        headers: { Origin: "https://entities.test" },
        body: JSON.stringify({ input: {} }),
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

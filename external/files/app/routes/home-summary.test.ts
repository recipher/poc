// @vitest-environment node
import type { CheckedCredential } from "@poc/auth/react-router.server";
import { testDb } from "@poc/db/testing";
import { type FakeAsker, fakeAsker } from "@poc/fga/testing";
import { credentialHeader } from "@poc/tools";
import { filesSummary } from "@poc/tools/files-home";
import { createStaticHandler, RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { available } from "../test/checked.ts";
import {
  counterparty,
  legalEntityId,
  memberGrants,
  ownGrants,
  person,
} from "../test/data.ts";
import { testStorage } from "../test/storage.ts";

const pat = person("Pat");
const olivia = person("Olivia");
const lucy = person("Lucy");
const grants = {
  [pat.email]: ownGrants("Acme Construction", "Brightside Homes"),
  [olivia.email]: memberGrants("UK Payroll Team"),
};

// Files has no key to check a credential with here, so the check is stood in
// for.
vi.mock("../lib/auth.server", async (original) => {
  const { auth } = await original<typeof import("../lib/auth.server")>();
  return {
    auth: {
      ...auth,
      checkHomeCredential: async (
        credential: string,
      ): Promise<CheckedCredential> => {
        const user = { pat, olivia, lucy }[credential];
        if (user) return { kind: "user", sid: "sid-1", user };
        return {
          kind: "refused",
          reason: credential === "unchecked" ? "unavailable" : "assertion",
        };
      },
    },
  };
});

const { db } = vi.hoisted(() => ({ db: { current: undefined as unknown } }));
vi.mock("../lib/db.server", () => ({
  filesDb: () => db.current,
  filesErasureDb: () => db.current,
}));

const fga = vi.hoisted(() => ({ unavailable: false }));
vi.mock("../lib/fga.server", async (original) => ({
  ...(await original<typeof import("../lib/fga.server")>()),
  fga: {
    asker: (email: string): FakeAsker => fakeAsker(grants[email] ?? {}, fga),
  },
}));

const filesDatabase = await testDb<DB>();
const storage = await testStorage();
db.current = filesDatabase;

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  fga.unavailable = false;
});
afterEach(() => vi.restoreAllMocks());

/** Asks Files' server for `path`, behind its root's middleware. */
async function ask(path: string, credential?: string) {
  const [root, home] = await Promise.all([
    import("../root"),
    import("./home-summary"),
  ]);
  const { queryRoute } = createStaticHandler([
    {
      id: "root",
      path: "/",
      middleware: root.middleware as never,
      children: [{ id: "home", path: "home", loader: home.loader as never }],
    },
  ]);
  const request = new Request(`https://files.test${path}`, {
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
  it("answers with numbers alone, of the shape Home reads, narrowed to the Account asked for", async () => {
    await available(filesDatabase, storage, {
      recipient: {
        legalEntityId: legalEntityId("Acme Construction Ltd"),
        counterparty: counterparty("Acme Construction"),
      },
      title: "Secret title",
    });

    const { status, headers, body } = await ask("/home", "pat");
    expect(status).toBe(200);
    expect(headers.get("Cache-Control")).toBe("no-store");
    expect(filesSummary.strict().parse(body)).toEqual(body);
    // Nothing in it but numbers, by the names of what they count.
    expect(JSON.stringify(body).replace(/"\w+":/g, "")).toMatch(/^[\d{},]+$/);

    const files = (answer: { body: unknown }) =>
      filesSummary.parse(answer.body).counterparty!.filesToDownload;
    const all = files({ body });
    expect(all).toBeGreaterThan(0);
    const { id } = counterparty("Brightside Homes");
    expect(files(await ask(`/home?account=${id}`, "pat"))).toBeLessThan(all);
  });

  it("answers a User with nothing in Files with nothing, refusing nobody", async () => {
    expect(await ask("/home", "olivia")).toMatchObject({
      status: 200,
      body: { staff: {} },
    });
    expect(await ask("/home", "lucy")).toMatchObject({ status: 200, body: {} });
  });

  it("doesn't count as using Files", async () => {
    await ask("/home", "pat");
    expect(
      await filesDatabase
        .selectFrom("people")
        .select("id")
        .where("id", "=", pat.id)
        .execute(),
    ).toEqual([]);
  });

  it.each([
    ["none", undefined],
    ["one that isn't valid", "forged"],
  ])("answers 401 to a credential that is %s", async (_, credential) => {
    expect(await ask("/home", credential)).toMatchObject({
      status: 401,
      body: { error: "credential" },
    });
  });

  it.each([
    ["FGA doesn't answer", "pat", true],
    ["the credential can't be checked", "unchecked", false],
  ])(
    "answers 503, not marked as Maintenance, when %s",
    async (_, credential, unavailable) => {
      fga.unavailable = unavailable;
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { status, body } = await ask("/home", credential);
      expect({ status, body }).toEqual({
        status: 503,
        body: { error: "unavailable" },
      });
    },
  );

  it("answers 401 to a request that reached it without the credential's check", async () => {
    const { loader } = await import("./home-summary");
    const response = await loader({
      request: new Request("https://files.test/home"),
      context: new RouterContextProvider(),
    });
    expect(response.status).toBe(401);
  });
});

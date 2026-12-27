import type { CheckClient, FgaLink } from "@poc/fga";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sst = vi.hoisted(() => ({ Resource: {} as Record<string, unknown> }));
vi.mock("sst", () => sst);

const fga = vi.hoisted(() => ({
  links: [] as unknown[],
  checks: [] as { body: unknown; consistency: unknown }[],
  administrators: new Set<string>(),
}));
vi.mock("@poc/fga", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@poc/fga")>();
  return {
    ...actual,
    // Track's own client, as `fgaReader` builds it from `TrackFga`,
    // answering from `fga.administrators`.
    fgaReader: (link: FgaLink): CheckClient => {
      fga.links.push(link);
      return {
        check: async (body, options) => {
          fga.checks.push({ body, consistency: options?.consistency });
          return {
            allowed:
              body.relation === "administrator" &&
              body.object === "platform:poc" &&
              fga.administrators.has(body.user),
          };
        },
        batchCheck: async () => ({ result: [] }),
        listObjects: async () => ({ objects: [] }),
      };
    },
  };
});

/** The module as a server with `resource`'s links loads it. */
async function loadWith(resource: Record<string, unknown>) {
  sst.Resource = resource;
  vi.resetModules();
  return import("./fga.server");
}

const link = { apiUrl: "http://fga.test", storeId: "s", modelId: "m" };

beforeEach(() => {
  fga.links = [];
  fga.checks = [];
  fga.administrators = new Set(["user:alice@example.com"]);
});

describe("fga", () => {
  it("reads as unavailable without Track's FGA link, never as a no", async () => {
    // Before the module loads, which takes console.error as it is then.
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { fga: trackFga } = await loadWith({});

    await expect(
      trackFga.asker("alice@example.com").check("app:track", "can_view"),
    ).rejects.toThrow(/isn't configured/);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("asks Track's own FGA client as the User", async () => {
    const { fga: trackFga } = await loadWith({ TrackFga: link });

    await trackFga.asker("bob@example.com").check("app:track", "can_view");
    expect(fga.links).toEqual([link]);
    expect(fga.checks[0]?.body).toEqual({
      user: "user:bob@example.com",
      relation: "can_view",
      object: "app:track",
    });
  });
});

describe("trackAdministratorCheck", () => {
  it("is missing without Track's FGA link, so Track starts no Impersonation", async () => {
    const { trackAdministratorCheck } = await loadWith({});
    expect(trackAdministratorCheck).toBeUndefined();
  });

  it("asks Track's own FGA client whether the User is an Administrator, with HIGHER_CONSISTENCY", async () => {
    const { trackAdministratorCheck: isAdministrator } = await loadWith({
      TrackFga: link,
    });

    expect(await isAdministrator?.("alice@example.com")).toBe(true);
    expect(await isAdministrator?.("bob@example.com")).toBe(false);
    expect(fga.links).toEqual([link]);
    expect(fga.checks[0]).toEqual({
      body: {
        user: "user:alice@example.com",
        relation: "administrator",
        object: "platform:poc",
      },
      consistency: "HIGHER_CONSISTENCY",
    });
  });
});

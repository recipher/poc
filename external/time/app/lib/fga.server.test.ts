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
    // Time's own client, as `fgaReader` builds it from `TimeFga`,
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

const { timeAdministratorCheck } = await import("./fga.server");

const link = { apiUrl: "http://fga.test", storeId: "s", modelId: "m" };

describe("timeAdministratorCheck", () => {
  beforeEach(() => {
    sst.Resource = {};
    fga.links = [];
    fga.checks = [];
    fga.administrators = new Set(["user:alice@example.com"]);
  });

  it("is missing without Time's FGA link, so Time starts no Impersonation", () => {
    expect(timeAdministratorCheck()).toBeUndefined();
  });

  it("asks Time's own FGA client whether the User is an Administrator, with HIGHER_CONSISTENCY", async () => {
    sst.Resource = { TimeFga: link };
    const isAdministrator = timeAdministratorCheck();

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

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
    // Holidays' own client, as `fgaReader` builds it from `HolidaysFga`,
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

const { holidaysAdministratorCheck } = await import("./fga.server");

const link = { apiUrl: "http://fga.test", storeId: "s", modelId: "m" };

describe("holidaysAdministratorCheck", () => {
  beforeEach(() => {
    sst.Resource = {};
    fga.links = [];
    fga.checks = [];
    fga.administrators = new Set(["user:alice@example.com"]);
  });

  it("is missing without Holidays' FGA link, so Holidays starts no Impersonation", () => {
    expect(holidaysAdministratorCheck()).toBeUndefined();
  });

  it("asks Holidays' own FGA client whether the User is an Administrator, with HIGHER_CONSISTENCY", async () => {
    sst.Resource = { HolidaysFga: link };
    const isAdministrator = holidaysAdministratorCheck();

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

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
  it("reads as unavailable without Expenses' FGA link, never as a no", async () => {
    // Before the module loads, which takes console.error as it is then.
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { fga: expensesFga } = await loadWith({});

    await expect(
      expensesFga.asker("alice@example.com").check("app:expenses", "can_view"),
    ).rejects.toThrow(/isn't configured/);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("asks Expenses' own FGA client as the User", async () => {
    const { fga: expensesFga } = await loadWith({ ExpensesFga: link });

    await expensesFga
      .asker("bob@example.com")
      .check("app:expenses", "can_view");
    expect(fga.links).toEqual([link]);
    expect(fga.checks[0]?.body).toEqual({
      user: "user:bob@example.com",
      relation: "can_view",
      object: "app:expenses",
    });
  });
});

describe("expensesAdministratorCheck", () => {
  it("is missing without Expenses' FGA link, so Expenses starts no Impersonation", async () => {
    const { expensesAdministratorCheck } = await loadWith({});
    expect(expensesAdministratorCheck).toBeUndefined();
  });

  it("asks Expenses' own FGA client whether the User is an Administrator, with HIGHER_CONSISTENCY", async () => {
    const { expensesAdministratorCheck: isAdministrator } = await loadWith({
      ExpensesFga: link,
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

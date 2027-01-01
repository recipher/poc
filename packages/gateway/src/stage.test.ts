import type { CheckClient, FgaLink } from "@poc/fga";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GatewayOptions } from "./gateway.ts";

const sst = vi.hoisted(() => ({ Resource: {} as Record<string, unknown> }));
vi.mock("sst", () => sst);

const fga = vi.hoisted(() => ({ links: [] as unknown[] }));
vi.mock("@poc/fga", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@poc/fga")>();
  return {
    ...actual,
    fgaReader: (link: FgaLink): CheckClient => {
      fga.links.push(link);
      return {
        check: async () => ({ allowed: true }),
        batchCheck: async () => ({ result: [] }),
        listObjects: async () => ({ objects: [] }),
      };
    },
  };
});

const made = vi.hoisted(() => ({ options: [] as unknown[] }));
vi.mock("./gateway.ts", () => ({
  createGateway: (options: unknown) => {
    made.options.push(options);
    return () => new Response();
  },
}));

const others = {
  App: { name: "poc", stage: "qa" },
  Auth0: { domain: "auth.test" },
  GatewayAuth: { audience: "a", clientId: "c", clientSecret: "s" },
  GatewayCredentialSigner: { privateKey: "k" },
};

const link = (storeId: string) => ({
  apiUrl: "http://fga.test",
  storeId,
  modelId: "m",
});

/** Whether the gateway made from these links lets a User call a Tool. */
async function mayCall(links: Record<string, unknown>) {
  sst.Resource = { ...others, ...links };
  vi.resetModules();
  const { stageGateway } = await import("./stage.ts");
  stageGateway();
  const { asker } = made.options.at(-1) as GatewayOptions;
  return asker("alice@example.com").check(
    "platform:poc",
    "can_use_external_agents",
  );
}

beforeEach(() => {
  fga.links = [];
  vi.stubEnv("GATEWAY_URL", "https://mcp.test/mcp");
  vi.stubEnv("SHELL_URL", "https://platform.test");
  vi.stubEnv("APP_URLS", "{}");
  vi.stubEnv("GATEWAY_CALLS_TABLE", "calls");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("a stage's gateway", () => {
  it("asks FGA through its own link, not the platform's", async () => {
    const own = link("own");

    await expect(
      mayCall({ Fga: link("platform"), GatewayFga: own }),
    ).resolves.toBe(true);
    expect(fga.links).toEqual([own]);
  });

  it("has no answer without its own link, though the platform's is there", async () => {
    // Before the module loads, which takes console.error as it is then.
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(mayCall({ Fga: link("platform") })).rejects.toThrow(
      /isn't configured/,
    );
    expect(fga.links).toEqual([]);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});

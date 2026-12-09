import { RouterContextProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { type CheckClient, FgaUnavailable } from "./asker.ts";
import {
  fgaContext,
  mayView,
  routerFga,
  visibleAppsOf,
} from "./react-router.server.ts";
import { fakeAsker } from "./testing.ts";

/** An SDK client granting `can_view` on `app:worker` to alice alone. */
function client(): CheckClient {
  return {
    async check({ user, relation, object }) {
      return {
        allowed:
          user === "user:alice@example.com" &&
          relation === "can_view" &&
          object === "app:worker",
      };
    },
    async batchCheck({ checks }) {
      return {
        result: checks.map(({ user, object, correlationId }) => ({
          correlationId,
          allowed: user === "user:alice@example.com" && object === "app:worker",
        })),
      };
    },
  };
}

/** A request's context, with `asker` as its `fgaContext`. */
function contextWith(asker: ReturnType<typeof fakeAsker>) {
  const context = new RouterContextProvider();
  context.set(fgaContext, asker);
  return context;
}

describe("routerFga", () => {
  it("gives an asker that asks as the request's User", async () => {
    const fga = routerFga(client());

    expect(
      await fga.asker("Alice@Example.com").check("app:worker", "can_view"),
    ).toBe(true);
    expect(
      await fga.asker("bob@example.com").check("app:worker", "can_view"),
    ).toBe(false);
  });

  it("without a client, answers every question with FgaUnavailable, never a no", async () => {
    const log = vi.fn();
    const asker = routerFga(undefined, { log }).asker("alice@example.com");

    await expect(asker.check("app:worker", "can_view")).rejects.toBeInstanceOf(
      FgaUnavailable,
    );
    await expect(asker.visibleApps()).rejects.toBeInstanceOf(FgaUnavailable);
    expect(JSON.stringify(log.mock.calls)).not.toContain("alice");
  });
});

describe("mayView", () => {
  it("is whether the request's User may view the App", async () => {
    const context = contextWith(fakeAsker({ "app:worker": ["can_view"] }));

    expect(await mayView(context, "worker")).toBe(true);
    expect(await mayView(context, "account")).toBe(false);
  });

  it("throws a 503 for the error boundary when FGA doesn't answer, never a no", async () => {
    const context = contextWith(fakeAsker({}, { unavailable: true }));

    await expect(mayView(context, "worker")).rejects.toMatchObject({
      init: { status: 503, statusText: "FGA is unavailable" },
    });
  });
});

describe("visibleAppsOf", () => {
  it("is the gated Apps the request's User sees", async () => {
    const context = contextWith(
      fakeAsker({ "app:worker": ["can_view"], "app:account": ["can_view"] }),
    );

    expect(await visibleAppsOf(context)).toEqual(["worker", "account"]);
  });

  it("is unavailable when FGA doesn't answer", async () => {
    const context = contextWith(fakeAsker({}, { unavailable: true }));

    expect(await visibleAppsOf(context)).toBe("unavailable");
  });

  it("rethrows any other failure", async () => {
    const asker = fakeAsker();
    asker.visibleApps = () => Promise.reject(new Error("bug"));

    await expect(visibleAppsOf(contextWith(asker))).rejects.toThrow("bug");
  });
});

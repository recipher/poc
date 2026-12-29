import {
  createStaticHandler,
  type MiddlewareFunction,
  RouterContextProvider,
} from "react-router";
import { describe, expect, it, vi } from "vitest";

import { type CheckClient, FgaUnavailable } from "./asker.ts";
import {
  appGate,
  askFga,
  fgaContext,
  mayCreate,
  mayView,
  movedOutOfView,
  recordActions,
  routerFga,
  viewableRecord,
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
    async listObjects() {
      return { objects: [] };
    },
  };
}

/** A request's context, with `asker` as its `fgaContext`. */
function contextWith(asker: ReturnType<typeof fakeAsker>) {
  const context = new RouterContextProvider();
  context.set(fgaContext, asker);
  return context;
}

describe("movedOutOfView", () => {
  const scotland = { country: "GB", region: "GB-SCT" };
  const wales = { country: "GB", region: "GB-WLS" };

  it("asks, live, whether the User may still view a record that changed place", async () => {
    const asker = fakeAsker({ "worker:kept": ["can_view"] });
    const check = vi.spyOn(asker, "check");
    const context = contextWith(asker);

    expect(await movedOutOfView(context, "worker:kept", scotland, wales)).toBe(
      false,
    );
    expect(await movedOutOfView(context, "worker:lost", scotland, wales)).toBe(
      true,
    );
    expect(check).toHaveBeenLastCalledWith("worker:lost", "can_view", {
      mutation: true,
    });
  });

  it("asks nothing of a record that stayed in its Country and Region", async () => {
    const asker = fakeAsker({});
    const check = vi.spyOn(asker, "check");

    expect(
      await movedOutOfView(contextWith(asker), "worker:a", scotland, {
        ...scotland,
      }),
    ).toBe(false);
    expect(check).not.toHaveBeenCalled();
  });

  it("is a no when FGA doesn't answer, as the save is in", async () => {
    const context = contextWith(fakeAsker({}, { unavailable: true }));

    expect(await movedOutOfView(context, "worker:a", scotland, wales)).toBe(
      false,
    );
  });
});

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

describe("askFga", () => {
  it("is the asker's answer for the request's User", async () => {
    const context = contextWith(fakeAsker({ "app:account": ["can_create"] }));

    expect(
      await askFga(context, (asker) =>
        asker.check("app:account", "can_create"),
      ),
    ).toBe(true);
  });

  it("throws a 503 for the error boundary when FGA doesn't answer, never a no", async () => {
    const context = contextWith(fakeAsker({}, { unavailable: true }));

    await expect(
      askFga(context, (asker) => asker.check("app:account", "can_create")),
    ).rejects.toMatchObject({
      init: { status: 503, statusText: "FGA is unavailable" },
    });
  });
});

describe("viewableRecord", () => {
  it("passes a record the User may view", async () => {
    const context = contextWith(fakeAsker({ "worker:1": ["can_view"] }));

    await expect(viewableRecord(context, "worker:1")).resolves.toBeUndefined();
  });

  it("throws Not found for one they may not", async () => {
    const context = contextWith(fakeAsker({ "worker:1": ["can_edit"] }));

    await expect(viewableRecord(context, "worker:1")).rejects.toMatchObject({
      init: { status: 404 },
    });
  });
});

describe("mayCreate", () => {
  it("is whether the User may add the App's records: can_create on it", async () => {
    const context = contextWith(fakeAsker({ "app:worker": ["can_create"] }));

    expect(await mayCreate(context, "worker")).toBe(true);
    expect(await mayCreate(context, "account")).toBe(false);
  });

  it("asks a mutation's with HIGHER_CONSISTENCY", async () => {
    const context = contextWith(
      fakeAsker({}, { stale: { "app:account": ["can_create"] } }),
    );

    expect(await mayCreate(context, "account")).toBe(true);
    expect(await mayCreate(context, "account", { mutation: true })).toBe(false);
  });

  it("throws a 503 when FGA doesn't answer, never a no", async () => {
    const context = contextWith(fakeAsker({}, { unavailable: true }));

    await expect(mayCreate(context, "worker")).rejects.toMatchObject({
      init: { status: 503 },
    });
  });
});

describe("recordActions", () => {
  it("is what the User may do with a record they may view", async () => {
    const context = contextWith(
      fakeAsker({ "account:1": ["can_view", "can_edit"] }),
    );

    expect(
      await recordActions(context, "account:1", ["can_edit", "can_archive"]),
    ).toEqual({ can_edit: true, can_archive: false });
  });

  it("asks can_view and the actions in one BatchCheck", async () => {
    const asker = fakeAsker({ "account:1": ["can_view"] });
    const can = vi.spyOn(asker, "can");

    await recordActions(contextWith(asker), "account:1", ["can_edit"]);

    expect(can).toHaveBeenCalledTimes(1);
    expect(can).toHaveBeenCalledWith("account:1", ["can_view", "can_edit"], {});
  });

  it("throws Not found for a record the User may not view, whatever else they may do", async () => {
    const context = contextWith(fakeAsker({ "account:1": ["can_edit"] }));

    await expect(
      recordActions(context, "account:1", ["can_edit"]),
    ).rejects.toMatchObject({ init: { status: 404 } });
  });

  it("asks a mutation's checks with HIGHER_CONSISTENCY", async () => {
    // The Owner changed: FGA's reads lag, a consistent read doesn't.
    const context = contextWith(
      fakeAsker({}, { stale: { "account:1": ["can_view", "can_edit"] } }),
    );

    expect(await recordActions(context, "account:1", ["can_edit"])).toEqual({
      can_edit: true,
    });
    await expect(
      recordActions(context, "account:1", ["can_edit"], { mutation: true }),
    ).rejects.toMatchObject({ init: { status: 404 } });
  });

  it("throws a 503 when FGA doesn't answer, never Not found", async () => {
    const context = contextWith(fakeAsker({}, { unavailable: true }));

    await expect(
      recordActions(context, "account:1", ["can_edit"]),
    ).rejects.toMatchObject({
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

/**
 * What an App's root and one of its pages, `/things/:id`, did with a
 * request, run through React Router's server handler as a document or
 * single-fetch request is: whether each loader and the page's action ran,
 * the status, and the root's error. `routes`, as `?_routes=` does, loads
 * only those routes.
 */
async function handle(
  middleware: MiddlewareFunction<Response>,
  asker: ReturnType<typeof fakeAsker>,
  {
    path = "/things/1",
    method = "GET",
    routes,
  }: { path?: string; method?: string; routes?: string[] } = {},
) {
  const ran: string[] = [];
  const handler = createStaticHandler([
    {
      id: "root",
      path: "/",
      middleware: [middleware as MiddlewareFunction],
      loader: () => (ran.push("root loader"), { root: true }),
      children: [
        {
          id: "thing",
          path: "things/:id",
          loader: () => (ran.push("thing loader"), { secret: "the thing" }),
          action: () => (ran.push("thing action"), { saved: true }),
        },
        { id: "auth", path: "auth/*", loader: () => (ran.push("auth"), null) },
      ],
    },
  ]);
  let result: { status: number; error: unknown } | undefined;
  await handler.query(
    new Request(`https://app.test${path}`, {
      method,
      ...(method === "POST" && { body: new FormData() }),
    }),
    {
      requestContext: contextWith(asker),
      ...(routes && {
        filterMatchesToLoad: (match) => routes.includes(match.route.id),
      }),
      generateMiddlewareResponse: async (query) => {
        const context = await query(
          new Request(`https://app.test${path}`, {
            method,
            ...(method === "POST" && { body: new FormData() }),
          }),
        );
        if (context instanceof Response) throw context;
        result = {
          status: context.statusCode,
          error: context.errors?.root ?? context.errors?.thing,
        };
        return new Response();
      },
    },
  );
  return { ran, ...result };
}

describe("appGate", () => {
  /** What the root loader gives, so the error boundary has it too. */
  const rootData = () => ({ user: "Alice", isolation: undefined });
  const gate = appGate("worker", rootData);

  it("lets a User who may view the App through to every loader and action", async () => {
    const viewer = fakeAsker({ "app:worker": ["can_view"] });

    expect(await handle(gate, viewer)).toMatchObject({
      status: 200,
      ran: ["root loader", "thing loader"],
    });
    expect((await handle(gate, viewer, { method: "POST" })).ran).toContain(
      "thing action",
    );
  });

  it("refuses anyone else with a 403 carrying the root's data, before any loader runs", async () => {
    const { ran, status, error } = await handle(gate, fakeAsker());

    expect(ran).toEqual([]);
    expect(status).toBe(403);
    expect(error).toMatchObject({
      status: 403,
      statusText: "Not permitted",
      data: { user: "Alice" },
    });
  });

  it("refuses a page's own data, asked for without the root's, as `?_routes=` does", async () => {
    const { ran, status } = await handle(gate, fakeAsker(), {
      routes: ["thing"],
    });

    expect(ran).toEqual([]);
    expect(status).toBe(403);
  });

  it("refuses an action", async () => {
    const { ran, status } = await handle(gate, fakeAsker(), {
      method: "POST",
    });

    expect(ran).toEqual([]);
    expect(status).toBe(403);
  });

  it("answers 503 carrying the root's data when FGA doesn't answer, never Not permitted", async () => {
    const { ran, error } = await handle(
      gate,
      fakeAsker({}, { unavailable: true }),
    );

    expect(ran).toEqual([]);
    expect(error).toMatchObject({
      status: 503,
      statusText: "FGA is unavailable",
      data: { user: "Alice" },
    });
  });

  it("lets sign-in's `/auth/*` through, which has no User to ask about", async () => {
    const { ran } = await handle(gate, fakeAsker(), { path: "/auth/callback" });

    expect(ran).toContain("auth");
  });
});

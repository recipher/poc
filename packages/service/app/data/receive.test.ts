// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  PageViewedDetail,
  PageViewedEvent,
  SessionEndedEvent,
} from "@poc/events";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  ManagementError,
  type ManagementUserPage,
} from "../lib/management-client.server.ts";
import { receive } from "./receive.server.ts";
import { createServiceData } from "./service.server.ts";

const db = await testDb<DB>();
const service = createServiceData(db);

/** A `Page viewed` Event for revision `revision` of a Page view. */
function pageViewed(
  detail: Partial<PageViewedDetail> & Pick<PageViewedDetail, "id">,
): PageViewedEvent {
  return {
    source: "poc.shell",
    detailType: "Page viewed",
    detail: {
      revision: 1,
      sid: "sid-receive",
      user: "auth0|bob",
      impersonator: null,
      app: "worker",
      location: "/workers",
      title: "Workers",
      via: "navigation",
      tab: "tab-1",
      time: "2026-12-20T10:00:00.000Z",
      received: "2026-12-20T10:00:01.000Z",
      ...detail,
    },
  };
}

/** A `Session ended` Event for `sid`, at `at`. */
function sessionEnded(sid: string, at: string): SessionEndedEvent {
  return {
    source: "poc.shell",
    detailType: "Session ended",
    detail: { id: crypto.randomUUID(), sid, at },
  };
}

describe("receiving a Session ended", () => {
  const now = new Date("2026-12-20T12:00:00.000Z");
  const data = createServiceData(db, { now: () => now });

  it("keeps when the Session ended, against its sid, so it shows as signed out", async () => {
    const sid = "sid-ended";
    await receive(
      db,
      pageViewed({ id: "00000000-0000-4000-8000-000000000021", sid }),
    );

    await receive(db, sessionEnded(sid, "2026-12-20T11:00:00.000Z"));

    expect(await data.session(sid)).toMatchObject({
      sid,
      status: "signed-out",
      ended: new Date("2026-12-20T11:00:00.000Z"),
    });
  });

  it("is harmless twice over, keeping the earliest end", async () => {
    const sid = "sid-ended-twice";
    await receive(
      db,
      pageViewed({ id: "00000000-0000-4000-8000-000000000022", sid }),
    );

    await receive(db, sessionEnded(sid, "2026-12-20T11:05:00.000Z"));
    await receive(db, sessionEnded(sid, "2026-12-20T11:00:00.000Z"));
    await receive(db, sessionEnded(sid, "2026-12-20T11:10:00.000Z"));

    expect(await data.session(sid)).toMatchObject({
      status: "signed-out",
      ended: new Date("2026-12-20T11:00:00.000Z"),
    });
  });

  it("is kept even before the Session's Page views arrive", async () => {
    const sid = "sid-ended-first";

    await receive(db, sessionEnded(sid, "2026-12-20T11:00:00.000Z"));
    await receive(
      db,
      pageViewed({ id: "00000000-0000-4000-8000-000000000023", sid }),
    );

    expect(await data.session(sid)).toMatchObject({ status: "signed-out" });
  });
});

describe("receiving a Page viewed", () => {
  it("keeps the Page view in its Session's Trail", async () => {
    const event = pageViewed({
      id: "00000000-0000-4000-8000-000000000001",
      sid: "sid-keeps",
      impersonator: "auth0|alice",
    });

    await receive(db, event);

    expect(await service.trail("sid-keeps")).toEqual([
      {
        id: event.detail.id,
        revision: 1,
        userSub: "auth0|bob",
        impersonatorSub: "auth0|alice",
        app: "worker",
        location: "/workers",
        title: "Workers",
        via: "navigation",
        tab: "tab-1",
        time: new Date("2026-12-20T10:00:00.000Z"),
        received: new Date("2026-12-20T10:00:01.000Z"),
      },
    ]);
  });

  it("keeps the highest revision, whatever order they arrive in", async () => {
    const id = "00000000-0000-4000-8000-000000000002";
    const sid = "sid-revisions";

    await receive(db, pageViewed({ id, sid, revision: 2, title: "Mia" }));
    await receive(db, pageViewed({ id, sid, revision: 1, title: "Loading…" }));
    await receive(db, pageViewed({ id, sid, revision: 2, title: "Mia" }));

    expect(await service.trail(sid)).toMatchObject([
      { id, revision: 2, title: "Mia" },
    ]);

    await receive(db, pageViewed({ id, sid, revision: 3, title: "Mia Novak" }));

    expect(await service.trail(sid)).toMatchObject([
      { id, revision: 3, title: "Mia Novak" },
    ]);
  });
});

describe("a Session", () => {
  const sid = "sid-session";
  const views = [
    ["00000000-0000-4000-8000-000000000031", "2026-12-20T10:02:00.000Z"],
    ["00000000-0000-4000-8000-000000000032", "2026-12-20T10:00:00.000Z"],
    ["00000000-0000-4000-8000-000000000033", "2026-12-20T10:05:00.000Z"],
  ] as const;
  beforeAll(async () => {
    for (const [id, time] of views) {
      await receive(db, pageViewed({ id, sid, time }));
    }
  });

  it("starts at its first Page view, and counts its Page views", async () => {
    const data = createServiceData(db, {
      now: () => new Date("2026-12-20T12:00:00.000Z"),
    });

    expect(await data.session(sid)).toEqual({
      sid,
      userSub: "auth0|bob",
      impersonatorSub: null,
      started: new Date("2026-12-20T10:00:00.000Z"),
      lastViewed: new Date("2026-12-20T10:05:00.000Z"),
      ended: null,
      pageViews: 3,
      status: "live",
    });
  });

  it("is expired without a Session ended, once Auth0's idle timeout has passed", async () => {
    const data = createServiceData(db, {
      now: () => new Date("2026-12-23T10:05:00.000Z"),
    });

    expect(await data.session(sid)).toMatchObject({ status: "expired" });
  });

  it("is undefined without Page views", async () => {
    expect(await service.session("sid-unknown")).toBeUndefined();
  });
});

describe("a User's Sessions", () => {
  const now = new Date("2026-12-20T12:00:00.000Z");
  const data = createServiceData(db, { now: () => now });
  const user = "auth0|sessions-carol";
  const impersonator = "auth0|sessions-dev";

  beforeAll(async () => {
    const views = [
      // Her first Session, two Page views, signed out.
      ["00000000-0000-4000-8000-000000000041", "sid-carol-1", null, "09:00"],
      ["00000000-0000-4000-8000-000000000042", "sid-carol-1", null, "09:10"],
      // Her latest, impersonated by dev.
      [
        "00000000-0000-4000-8000-000000000043",
        "sid-carol-3",
        impersonator,
        "11:00",
      ],
      // Between them, one Page view.
      ["00000000-0000-4000-8000-000000000044", "sid-carol-2", null, "10:00"],
    ] as const;
    for (const [id, sid, by, time] of views) {
      await receive(
        db,
        pageViewed({
          id,
          sid,
          user,
          impersonator: by,
          time: `2026-12-20T${time}:00.000Z`,
        }),
      );
    }
    // dev's own Session.
    await receive(
      db,
      pageViewed({
        id: "00000000-0000-4000-8000-000000000045",
        sid: "sid-dev-1",
        user: impersonator,
        time: "2026-12-20T08:00:00.000Z",
      }),
    );
    await receive(db, sessionEnded("sid-carol-1", "2026-12-20T09:15:00.000Z"));
  });

  it("lists them newest first, each with its start, number of Page views and status", async () => {
    expect(await data.sessions(user)).toEqual([
      {
        sid: "sid-carol-3",
        userSub: user,
        impersonatorSub: impersonator,
        started: new Date("2026-12-20T11:00:00.000Z"),
        lastViewed: new Date("2026-12-20T11:00:00.000Z"),
        ended: null,
        pageViews: 1,
        status: "live",
      },
      {
        sid: "sid-carol-2",
        userSub: user,
        impersonatorSub: null,
        started: new Date("2026-12-20T10:00:00.000Z"),
        lastViewed: new Date("2026-12-20T10:00:00.000Z"),
        ended: null,
        pageViews: 1,
        status: "live",
      },
      {
        sid: "sid-carol-1",
        userSub: user,
        impersonatorSub: null,
        started: new Date("2026-12-20T09:00:00.000Z"),
        lastViewed: new Date("2026-12-20T09:10:00.000Z"),
        ended: new Date("2026-12-20T09:15:00.000Z"),
        pageViews: 2,
        status: "signed-out",
      },
    ]);
  });

  it("lists a Session with an Impersonation under the Impersonator too", async () => {
    expect(
      (await data.sessions(impersonator)).map(({ sid, userSub }) => [
        sid,
        userSub,
      ]),
    ).toEqual([
      ["sid-carol-3", user],
      ["sid-dev-1", impersonator],
    ]);
  });

  it("is empty for a User with no Page views", async () => {
    expect(await data.sessions("auth0|nobody")).toEqual([]);
  });
});

describe("a Session's Trail", () => {
  it("lists only that Session's Page views, in time order", async () => {
    const sid = "sid-order";
    const at = (minute: number) => `2026-12-20T10:0${minute}:00.000Z` as const;
    await receive(
      db,
      pageViewed({
        id: "00000000-0000-4000-8000-000000000013",
        sid,
        time: at(3),
        title: "Third",
      }),
    );
    await receive(
      db,
      pageViewed({
        id: "00000000-0000-4000-8000-000000000011",
        sid,
        time: at(1),
        title: "First",
      }),
    );
    await receive(
      db,
      pageViewed({
        id: "00000000-0000-4000-8000-000000000012",
        sid,
        time: at(2),
        title: "Second",
      }),
    );
    await receive(
      db,
      pageViewed({
        id: "00000000-0000-4000-8000-000000000014",
        sid: "sid-other",
        time: at(2),
        title: "Someone else's",
      }),
    );

    expect((await service.trail(sid)).map(({ title }) => title)).toEqual([
      "First",
      "Second",
      "Third",
    ]);
  });

  it("is empty for a Session with no Page views", async () => {
    expect(await service.trail("sid-unknown")).toEqual([]);
  });
});

describe("a User", () => {
  /** A Management API that knows only bob, and fails for `auth0|broken`. */
  const management = {
    getUser: async (id: string) => {
      if (id === "auth0|bob") {
        return { user_id: id, name: "Bob", email: "bob@example.com" };
      }
      if (id === "auth0|broken") throw new Error("Auth0 is down");
      throw new ManagementError(404, "The user does not exist.");
    },
    searchUsers: async (): Promise<ManagementUserPage> => {
      throw new Error("Not searched");
    },
  };

  it("is found by name or email through the Management API's user search", async () => {
    const searched: unknown[] = [];
    const data = createServiceData(db, {
      management: {
        ...management,
        searchUsers: async (search) => {
          searched.push(search);
          return {
            start: 0,
            limit: 10,
            length: 2,
            total: 2,
            users: [
              { user_id: "auth0|bob", name: "Bob", email: "bob@example.com" },
              { user_id: "auth0|nameless" },
            ],
          };
        },
      },
    });

    await expect(data.searchUsers("bob")).resolves.toEqual([
      { sub: "auth0|bob", name: "Bob", email: "bob@example.com" },
      { sub: "auth0|nameless", name: "auth0|nameless", email: "" },
    ]);
    expect(searched).toEqual([{ search: "bob", page: 0, perPage: 10 }]);
  });

  it("finds nobody when the search fails or there's no Management API", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const data = createServiceData(db, {
      management: {
        ...management,
        searchUsers: async () => {
          throw new Error("Auth0 is down");
        },
      },
    });

    await expect(data.searchUsers("bob")).resolves.toEqual([]);
    expect(logged).toHaveBeenCalledOnce();
    await expect(service.searchUsers("bob")).resolves.toEqual([]);
    logged.mockRestore();
  });

  it("is looked up by `sub` through the Management API", async () => {
    await expect(
      createServiceData(db, { management }).user("auth0|bob"),
    ).resolves.toEqual({
      sub: "auth0|bob",
      name: "Bob",
      email: "bob@example.com",
    });
  });

  it("is unknown when the Management API has no such User, fails, or isn't there", async () => {
    const data = createServiceData(db, { management });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(data.user("auth0|gone")).resolves.toBeUndefined();
    expect(logged).not.toHaveBeenCalled();
    await expect(data.user("auth0|broken")).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalledOnce();
    await expect(service.user("auth0|bob")).resolves.toBeUndefined();
    logged.mockRestore();
  });
});

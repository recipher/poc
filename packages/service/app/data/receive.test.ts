// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { PageViewedDetail, PageViewedEvent } from "@poc/events";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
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
        user: "auth0|bob",
        impersonator: "auth0|alice",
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

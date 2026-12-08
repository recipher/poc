import { type BusEvent, shellDetailTypes } from "@poc/events";
import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Applies an Event from the Bus to Service's database, as `service_app`.
 * Service's rule names only the Shell's `source` (ADR 0037).
 *
 * A `Page viewed` is upserted on its `id`, keeping the highest `revision`,
 * so a duplicate, or a title-only change arriving before the revision it
 * replaces, changes nothing: the last title wins whatever the order.
 *
 * A `Session ended` keeps when the Session ended against its `sid`, the
 * earliest if it comes more than once, as when a Session ended by an Email
 * change is then signed out. It may arrive before the Session's Page views.
 */
export async function receive(db: Kysely<DB>, event: BusEvent): Promise<void> {
  if (event.detailType === shellDetailTypes.sessionEnded) {
    const { sid, at } = event.detail;
    await db
      .insertInto("sessionEnds")
      .values({ sid, at })
      .onConflict((oc) =>
        oc
          .column("sid")
          .doUpdateSet(({ ref }) => ({ at: ref("excluded.at") }))
          .where(sql<boolean>`session_ends.at > excluded.at`),
      )
      .execute();
    return;
  }
  if (event.detailType !== shellDetailTypes.pageViewed) {
    console.warn(
      `Acknowledged "${event.detailType}" from ${event.source}: Service keeps nothing of it`,
    );
    return;
  }
  const { user, impersonator, ...pageView } = event.detail;
  const row = { ...pageView, userSub: user, impersonatorSub: impersonator };
  await db
    .insertInto("pageViews")
    .values(row)
    .onConflict((oc) =>
      oc
        .column("id")
        .doUpdateSet(({ ref }) => ({
          revision: ref("excluded.revision"),
          title: ref("excluded.title"),
          location: ref("excluded.location"),
          via: ref("excluded.via"),
          time: ref("excluded.time"),
          received: ref("excluded.received"),
        }))
        .where(sql<boolean>`page_views.revision < excluded.revision`),
    )
    .execute();
}

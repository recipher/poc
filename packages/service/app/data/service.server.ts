import type { Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";

/**
 * A Page view in a Trail: one change of Location in an App (ADR 0037), at
 * its highest revision. `user` is the User's `sub` (the Impersonated User's,
 * while impersonating) and `impersonator` the Impersonator's, or null.
 */
export interface PageView {
  id: string;
  revision: number;
  user: string;
  impersonator: string | null;
  app: string;
  location: string;
  title: string;
  via: string;
  tab: string;
  /** The browser's clock. */
  time: Date;
  /** The Shell server's clock. */
  received: Date;
}

/** What Service's loaders read, for one request. */
export interface ServiceData {
  /** The Session `sid`'s Trail: its Page views, in time order. */
  trail(sid: string): Promise<PageView[]>;
}

/** Service's data, read from its own database as `service_app`. */
export function createServiceData(db: Kysely<DB>): ServiceData {
  return {
    trail: (sid) =>
      db
        .selectFrom("pageViews")
        .select([
          "id",
          "revision",
          "userSub as user",
          "impersonatorSub as impersonator",
          "app",
          "location",
          "title",
          "via",
          "tab",
          "time",
          "received",
        ])
        .where("sid", "=", sid)
        // `id` breaks a tie, so the order holds from one read to the next.
        .orderBy("time")
        .orderBy("id")
        .execute(),
  };
}

/**
 * The request's `ServiceData`, which the root middleware sets. Loaders read
 * through it and never touch Kysely.
 */
export const serviceDataContext = createContext<ServiceData>();

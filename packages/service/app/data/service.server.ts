import type { Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import {
  type ManagementClient,
  ManagementError,
} from "../lib/management-client.server.ts";
import { type SessionStatus, sessionStatus } from "./session-status.ts";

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

/**
 * A Session, as its Page views and any `Session ended` tell it (ADR 0037).
 * Times are the browser's clock, as the Page views' are, but `ended`, which
 * is the clock of the server that ended it.
 */
export interface Session {
  sid: string;
  /** Its start: the time of its first Page view. */
  started: Date;
  /** The time of its last Page view. */
  lastViewed: Date;
  /** When it ended, from its `Session ended`, or null without one. */
  ended: Date | null;
  /** How many Page views it has. */
  pageViews: number;
  /** Live, signed out or expired, at the time it was read. */
  status: SessionStatus;
}

/**
 * A User, as the Management API has them now: Service keeps nothing about
 * Users but their `sub` (ADR 0037).
 */
export interface ServiceUser {
  sub: string;
  name: string;
  email: string;
}

/** What Service's loaders read, for one request. */
export interface ServiceData {
  /** The Session `sid`'s Trail: its Page views, in time order. */
  trail(sid: string): Promise<PageView[]>;
  /**
   * The Session `sid`, with its status now, or undefined if it has no Page
   * views.
   */
  session(sid: string): Promise<Session | undefined>;
  /**
   * The User `sub`, looked up by id through `ServiceManagement`, or
   * undefined if there's no such User, no client, or the lookup failed.
   */
  user(sub: string): Promise<ServiceUser | undefined>;
}

export interface ServiceDataOptions {
  /** The clock a Session's status is read by. */
  now?: () => Date;
  /** Service's Management API client, `ServiceManagement`, if it has one. */
  management?: Pick<ManagementClient, "getUser">;
}

/** Service's data, read from its own database as `service_app`. */
export function createServiceData(
  db: Kysely<DB>,
  { now = () => new Date(), management }: ServiceDataOptions = {},
): ServiceData {
  return {
    user: async (sub) => {
      if (!management) return undefined;
      try {
        const user = await management.getUser(sub);
        return { sub, name: user.name ?? sub, email: user.email ?? "" };
      } catch (error) {
        // A name is a nicety: the Trail shows the `sub` without one.
        if (!(error instanceof ManagementError && error.status === 404)) {
          console.error(`Couldn't look up User ${sub}`, error);
        }
        return undefined;
      }
    },
    session: async (sid) => {
      const row = await db
        .selectFrom("pageViews")
        .leftJoin("sessionEnds", "sessionEnds.sid", "pageViews.sid")
        .select(({ fn }) => [
          "pageViews.sid",
          fn.min<Date>("pageViews.time").as("started"),
          fn.max<Date>("pageViews.time").as("lastViewed"),
          fn.min<Date | null>("sessionEnds.at").as("ended"),
          fn.countAll<string>().as("pageViews"),
        ])
        .where("pageViews.sid", "=", sid)
        .groupBy("pageViews.sid")
        .executeTakeFirst();
      if (!row) return undefined;
      const times = {
        started: row.started,
        lastViewed: row.lastViewed,
        ended: row.ended,
      };
      return {
        sid: row.sid,
        ...times,
        pageViews: Number(row.pageViews),
        status: sessionStatus(times, now()),
      };
    },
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

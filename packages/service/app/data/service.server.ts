import type { Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import {
  type ManagementClient,
  ManagementError,
} from "../lib/management-client.server.ts";
import {
  type SessionStatus,
  sessionStatus,
  type SessionTimes,
} from "./session-status.ts";

/**
 * A Page view in a Trail: one change of Location in an App (ADR 0037), at
 * its highest revision. `userSub` is the User's `sub` (the Impersonated
 * User's, while impersonating) and `impersonatorSub` the Impersonator's, or
 * null.
 */
export interface PageView {
  id: string;
  revision: number;
  userSub: string;
  impersonatorSub: string | null;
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
export interface Session extends SessionTimes {
  sid: string;
  userSub: string;
  impersonatorSub: string | null;
  pageViews: number;
  status: SessionStatus;
}

export interface NamedUser {
  sub: string;
  name: string;
}

/** Service keeps nothing about Users but their `sub` (ADR 0037). */
export interface ServiceUser extends NamedUser {
  email: string;
}

export interface ServiceData {
  trail(sid: string): Promise<PageView[]>;
  session(sid: string): Promise<Session | undefined>;
  /** Includes Sessions where `sub` was the User or the Impersonator, newest first. */
  sessions(sub: string): Promise<Session[]>;
  user(sub: string): Promise<ServiceUser | undefined>;
  searchUsers(text: string): Promise<ServiceUser[]>;
}

export interface ServiceDataOptions {
  now?: () => Date;
  management?: Pick<ManagementClient, "getUser" | "searchUsers">;
}

export const searchPage = 10;

export function createServiceData(
  db: Kysely<DB>,
  { now = () => new Date(), management }: ServiceDataOptions = {},
): ServiceData {
  async function sessionsWhere(
    where: (query: typeof sessionQuery) => typeof sessionQuery,
  ): Promise<Session[]> {
    const rows = await where(sessionQuery)
      .orderBy("started", "desc")
      .orderBy("pageViews.sid")
      .execute();
    return rows.map((row) => {
      const times = {
        started: row.started,
        lastViewed: row.lastViewed,
        ended: row.ended,
      };
      return {
        sid: row.sid,
        userSub: row.userSub,
        impersonatorSub: row.impersonatorSub,
        ...times,
        pageViews: Number(row.pageViews),
        status: sessionStatus(times, now()),
      };
    });
  }
  // Each Session's aggregate: a Session has one User and one Impersonator
  // throughout, as Impersonation lasts the whole Session.
  const sessionQuery = db
    .selectFrom("pageViews")
    .leftJoin("sessionEnds", "sessionEnds.sid", "pageViews.sid")
    .select(({ fn }) => [
      "pageViews.sid",
      fn.min<string>("pageViews.userSub").as("userSub"),
      fn.max<string | null>("pageViews.impersonatorSub").as("impersonatorSub"),
      fn.min<Date>("pageViews.time").as("started"),
      fn.max<Date>("pageViews.time").as("lastViewed"),
      fn.min<Date | null>("sessionEnds.at").as("ended"),
      fn.countAll<string>().as("pageViews"),
    ])
    .groupBy("pageViews.sid");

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
    searchUsers: async (text) => {
      if (!management) return [];
      try {
        const { users } = await management.searchUsers({
          search: text,
          page: 0,
          perPage: searchPage,
        });
        return users.map((user) => ({
          sub: user.user_id,
          name: user.name ?? user.user_id,
          email: user.email ?? "",
        }));
      } catch (error) {
        // A pasted `sub` or Session id still finds its Sessions.
        console.error("Couldn't search Users", error);
        return [];
      }
    },
    session: async (sid) =>
      (
        await sessionsWhere((query) => query.where("pageViews.sid", "=", sid))
      )[0],
    sessions: (sub) =>
      sessionsWhere((query) =>
        query.where("pageViews.sid", "in", (db) =>
          db
            .selectFrom("pageViews")
            .select("sid")
            .where((where) =>
              where.or([
                where("userSub", "=", sub),
                where("impersonatorSub", "=", sub),
              ]),
            ),
        ),
      ),
    trail: (sid) =>
      db
        .selectFrom("pageViews")
        .select([
          "id",
          "revision",
          "userSub",
          "impersonatorSub",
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

export const serviceDataContext = createContext<ServiceData>();

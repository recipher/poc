// `@poc/tools/gather`: how a server that offers the Apps' Tools on gathers
// their lists, over `@poc/tools/client`. Server-only. It knows nothing of who
// the Tools are offered to, or of how a User is proved to an App.

import type { AppTools, Unanswered, ToolsListed } from "./client.ts";
import { listedTool } from "./envelope.ts";

/** How long an App's list of Tools is used before it's asked again, in ms. */
export const toolListCacheMs = 5 * 60 * 1000;

/** How long a gathering waits for the Apps' lists of Tools, in ms. */
export const toolListWaitMs = 3_000;

/**
 * How long an App is given to answer with its list, in ms, the gatherings that
 * stopped waiting for it gone on: well inside its credential's life.
 */
export const toolListLimitMs = 20_000;

/** The most characters a Tool's name may have, its App's slug included. */
export const toolNameLimit = 64;

/** An App's Tool as it's offered on. */
export interface OfferedTool {
  /** Its {@link offeredName}. */
  name: string;
  description: string;
  /** JSON Schema. */
  input: Record<string, unknown>;
  /** Its App, by slug, and its name within that App. */
  app: string;
  tool: string;
  /** Whether its results carry Holidays' data. */
  carriesHolidays: boolean;
  /** Whether it acts: a Tool that doesn't say it reads does. */
  acts: boolean;
}

/** What one gathering came to. */
export interface GatheredTools {
  /**
   * In a fixed order: the Apps', then each App's own. None of an App in
   * `noAccess`, whatever list of its Tools is known, unless the caller
   * offers those too (`offersRefused`).
   */
  tools: OfferedTool[];
  /** The Apps with no known list, by slug: none of their Tools are offered. */
  leftOut: string[];
  /** Those of `leftOut` that were in Maintenance when last asked. */
  inMaintenance?: string[];
  /**
   * The Apps that refused this gathering's User their list (a 403): the
   * User has no access to them, so their Tools are among `tools` only for
   * a caller that `offersRefused`.
   */
  noAccess?: string[];
}

/**
 * A credential for the App `app`, signed for one call (ADR 0091), or that
 * there's none, which asks the App nothing.
 */
export type CredentialFor = (
  app: string,
) => Promise<
  { kind: "credential"; credential: string } | { kind: "unavailable" }
>;

/**
 * The name a Tool is offered under: its App's slug, then its
 * own (`worker_find_workers`), so no App can take another's.
 */
export const offeredName = (app: string, tool: string) => `${app}_${tool}`;

/**
 * An App's list as it's offered on. A malformed Tool, one whose name an
 * earlier one has or the caller keeps (`reserved`), or one over
 * {@link toolNameLimit} with its prefix, is dropped and logged, and the
 * rest kept.
 */
function offered(
  app: string,
  listed: unknown[],
  {
    caller,
    reserved,
    log,
  }: Required<Pick<ToolGathererOptions, "caller" | "reserved" | "log">>,
): OfferedTool[] {
  const tools: OfferedTool[] = [];
  for (const each of listed) {
    const parsed = listedTool.safeParse(each);
    if (!parsed.success) {
      log(`${caller} dropped a malformed Tool of ${app}'s.`);
      continue;
    }
    const {
      name: tool,
      description,
      input,
      kind,
      carriesHolidays,
    } = parsed.data;
    const name = offeredName(app, tool);
    if (name.length > toolNameLimit) {
      log(
        `${caller} dropped ${app}'s Tool ${tool}: ${name} is over ${toolNameLimit} characters.`,
      );
      continue;
    }
    if (reserved.includes(name)) {
      log(
        `${caller} dropped ${app}'s Tool ${tool}: ${name} is the Shell's own.`,
      );
      continue;
    }
    if (tools.some((earlier) => earlier.name === name)) {
      log(`${caller} dropped ${app}'s second Tool named ${tool}.`);
      continue;
    }
    tools.push({
      app,
      tool,
      name,
      description,
      input,
      carriesHolidays,
      acts: kind === "acts",
    });
  }
  return tools;
}

/** Why an App gave neither a result nor a refusal, as a log names it. */
export const loggedAs = (not: Unanswered): string =>
  not.kind === "unavailable" ? `unavailable: ${not.why}` : not.kind;

/**
 * What's logged for a list of Tools an App didn't give: the App, the
 * `sub` of the User whose gathering asked, how long the App was waited for in
 * ms, and what became of it: `limit` for one given up on at
 * {@link toolListLimitMs}, `not_permitted` (a 403), `credential` (a 401),
 * or `unavailable: …` by how it failed. Never the credential.
 */
export interface ToolListLog {
  app: string;
  sub: string;
  ms: number;
  outcome: string;
}

/** Logs one list of Tools that didn't come, as a line of JSON, a warning. */
function logToolList(entry: ToolListLog): void {
  console.warn(JSON.stringify({ log: "tool-list", ...entry }));
}

export interface ToolGathererOptions {
  /** Who gathers, as the messages to `log` begin: "The Assistant". */
  caller: string;
  /**
   * Names the caller offers Tools of the Shell's own under (ADR 0092): no
   * App's Tool is offered under one, whatever its slug and name join to.
   */
  reserved?: readonly string[];
  /**
   * Offers a User the known Tools of an App that refused them its list, so
   * that every User is offered the same: each call is the App's to refuse.
   */
  offersRefused?: boolean;
  /** The Apps that offer Tools, by slug, in the order they're offered. */
  apps: readonly string[];
  /** How the Apps are reached. */
  client: AppTools;
  /** The server's clock. */
  now?: () => Date;
  /** How long a list is used before its App is asked again, in ms. */
  cacheMs?: number;
  /** How long a gathering waits for the Apps' lists, in ms. */
  waitMs?: number;
  /** How long an App is given to answer with its list, in ms. */
  limitMs?: number;
  /** Told of each Tool dropped, and of an App that couldn't be asked. */
  log?: (message: string) => void;
  /**
   * Told of each list an App was asked for and didn't give: given up on,
   * refused or failed. A list that came, Maintenance and an App serving no
   * Tools are told to nobody. A warning line of JSON by default.
   */
  logUnlisted?: (entry: ToolListLog) => void;
}

/**
 * Gathers the Apps' Tools each time they're needed, and keeps each App's list in this
 * server for `toolListCacheMs`: one list for every User, since the Apps do
 * the refusing.
 */
export interface ToolGatherer {
  /**
   * The Tools just now, for one User. Every App whose list is older than the
   * cache allows is asked at once, with a credential of that User's, and
   * waited for {@link toolListWaitMs} at most. An App that doesn't answer
   * in that time keeps its last known list; with none, it's left out. It
   * goes on being asked, for {@link toolListLimitMs} at most, and what it
   * answers is kept for the gatherings after: one that begins meanwhile
   * waits on the same request and asks no second. An App that answers 404
   * serves no Tools, which counts as offering none. One that answers 403
   * refuses the User whose credential asked, not the list every User
   * shares: what's known of it stays as it was, and that User's gathering is
   * told (`noAccess`) if it's still waiting, and offered none of its Tools
   * unless the caller `offersRefused`.
   *
   * `userSub` is that User's, for the log of a list that doesn't come.
   */
  gather(credentialFor: CredentialFor, userSub: string): Promise<GatheredTools>;
  /**
   * Has the App `app` asked again by the next gathering, keeping its last
   * known list meanwhile: for a call to a Tool that has gone.
   */
  askAgain(app: string): void;
}

/** A request for an App's list that is under way. */
interface Asking {
  /** What the App answered, or nothing where it wasn't asked or was given up on. */
  answered: Promise<ToolsListed | undefined>;
  /** When it began, by the server's clock, in ms. */
  since: number;
  /** Ends it. */
  givenUp: AbortController;
}

export function toolGatherer({
  caller,
  reserved = [],
  offersRefused = false,
  apps,
  client,
  now = () => new Date(),
  cacheMs = toolListCacheMs,
  waitMs = toolListWaitMs,
  limitMs = toolListLimitMs,
  log = (message) => console.warn(message),
  logUnlisted = logToolList,
}: ToolGathererOptions): ToolGatherer {
  /** Each App's last known list, and when it was listed. */
  const known = new Map<string, { tools: OfferedTool[]; listed: number }>();
  /** The Apps in Maintenance when last asked for their list. */
  const inMaintenance = new Set<string>();

  /** The Apps being asked for their list: one request each at a time. */
  const asking = new Map<string, Asking>();

  /** Keeps what `app` answered of itself, the same whoever asked. */
  function keep(app: string, listed: ToolsListed): void {
    if (listed.kind === "maintenance") inMaintenance.add(app);
    else inMaintenance.delete(app);
    if (listed.kind === "listed") {
      known.set(app, {
        tools: offered(app, listed.tools, { caller, reserved, log }),
        listed: now().getTime(),
      });
    } else if (listed.kind === "no_such_tool") {
      known.set(app, { tools: [], listed: now().getTime() });
    }
  }

  /**
   * The request under way for `app`'s list, begun now with a credential of
   * `credentialFor`'s unless one is running. It outlives the gathering that
   * began it, to `limitMs` at most, and keeps what the App answers within
   * that. It never rejects: an App that couldn't be asked answers nothing.
   * A list that doesn't come is logged once, under `userSub`, whose
   * credential asked.
   *
   * A request older than `limitMs` by the clock is one whose own timer
   * hasn't run, the server having been frozen meanwhile: it's given up on
   * here and its answer, should it come, is dropped.
   */
  function ask(
    app: string,
    credentialFor: CredentialFor,
    userSub: string,
  ): { answered: Asking["answered"]; begun: boolean } {
    const running = asking.get(app);
    const overdue = (since: number) => now().getTime() - since >= limitMs;
    if (running && !overdue(running.since)) {
      return { answered: running.answered, begun: false };
    }
    running?.givenUp.abort();

    const givenUp = new AbortController();
    const since = now().getTime();
    const timer = setTimeout(() => givenUp.abort(), limitMs);
    // A request nobody waits for doesn't keep the server from stopping.
    timer.unref();
    const answered = (async () => {
      const issued = await credentialFor(app);
      if (issued.kind !== "credential") return undefined;
      const listed = await client.list(app, issued.credential, givenUp.signal);
      const unlisted = (outcome: string) =>
        logUnlisted({
          app,
          sub: userSub,
          ms: now().getTime() - since,
          outcome,
        });
      if (givenUp.signal.aborted || overdue(since)) {
        unlisted("limit");
        return undefined;
      }
      if (
        listed.kind === "not_permitted" ||
        listed.kind === "credential" ||
        listed.kind === "unavailable"
      ) {
        unlisted(loggedAs(listed));
      }
      keep(app, listed);
      return listed;
    })()
      .catch((error: unknown) => {
        log(`${caller} couldn't ask ${app} for its Tools: ${String(error)}`);
        return undefined;
      })
      .finally(() => {
        clearTimeout(timer);
        if (asking.get(app)?.answered === answered) asking.delete(app);
      });
    asking.set(app, { answered, since, givenUp });
    return { answered, begun: true };
  }

  return {
    async gather(credentialFor, userSub) {
      const stale = apps.filter((app) => {
        const list = known.get(app);
        return !list || now().getTime() - list.listed >= cacheMs;
      });
      const noAccess = new Set<string>();
      if (stale.length > 0) {
        const asked = Promise.all(
          stale.map(async (app) => {
            const { answered, begun } = ask(app, credentialFor, userSub);
            const listed = await answered;
            // A 403 is the answer to the User whose credential asked.
            if (begun && listed?.kind === "not_permitted") noAccess.add(app);
          }),
        );
        let timer: NodeJS.Timeout | undefined;
        const waited = new Promise<void>((resolve) => {
          timer = setTimeout(resolve, waitMs);
        });
        // Not a moment longer: the requests run on without this gathering.
        await Promise.race([asked, waited]);
        clearTimeout(timer);
      }
      const leftOut = apps.filter((app) => !known.has(app));
      return {
        tools: apps.flatMap((app) =>
          noAccess.has(app) && !offersRefused
            ? []
            : (known.get(app)?.tools ?? []),
        ),
        leftOut,
        inMaintenance: leftOut.filter((app) => inMaintenance.has(app)),
        noAccess: apps.filter((app) => noAccess.has(app)),
      };
    },

    askAgain(app) {
      const list = known.get(app);
      if (list) list.listed = -Infinity;
    },
  };
}

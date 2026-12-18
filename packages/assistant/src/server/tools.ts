import type { IssuedCredential } from "@poc/auth/react-router.server";
import type { AppTools } from "@poc/tools/client";
import { z } from "zod";

import type { ModelTool } from "./model.ts";

/** How long an App's list of Tools is used before it's asked again, in ms. */
export const toolListCacheMs = 5 * 60 * 1000;

/** How long a reply waits for the Apps' lists of Tools, in ms. */
export const toolListWaitMs = 3_000;

/** The most characters a Tool's name may have, its App's slug included. */
export const toolNameLimit = 64;

/** A Tool on offer for a reply: an App's, as the model is offered it. */
export interface OfferedTool extends ModelTool {
  /** Its App, by slug, and its name within that App. */
  app: string;
  tool: string;
  /** Whether its results carry Holidays' data. */
  holidays: boolean;
}

/** The Tools gathered for one reply, the same for its every model call. */
export interface GatheredTools {
  /** In a fixed order: the Apps', then each App's own. */
  tools: OfferedTool[];
  /** The Apps with no known list, by slug: none of their Tools are offered. */
  leftOut: string[];
  /** Those of `leftOut` that were in Maintenance when last asked. */
  inMaintenance?: string[];
  /**
   * The Apps that refused this reply's User their list (a 403): the User
   * has no access to them, whether or not a list of theirs is known.
   */
  noAccess?: string[];
}

/** A credential for the App `app`, signed for one call (ADR 0091). */
export type CredentialFor = (app: string) => Promise<IssuedCredential>;

/**
 * A Tool as an App may list it: `kind` and `holidays` may be left out, and
 * a Tool that doesn't say whether it reads or acts counts as one that acts.
 * The name's characters are those Bedrock takes.
 */
const listedTool = z.object({
  name: z.string().regex(/^[a-zA-Z0-9_-]+$/),
  description: z.string().min(1),
  input: z
    .record(z.string(), z.unknown())
    .refine((schema) => schema.type === "object"),
  kind: z.enum(["reads", "acts"]).default("acts"),
  holidays: z.boolean().default(false),
});

/**
 * The name a Tool is offered to the model under: its App's slug, then its
 * own (`worker_find_workers`), so no App can take another's.
 */
export const offeredName = (app: string, tool: string) => `${app}_${tool}`;

/**
 * An App's list as the model is offered it. A malformed Tool, one whose
 * name an earlier one has, or one over {@link toolNameLimit} with its
 * prefix, is dropped and logged, and the rest kept.
 *
 * A Tool that acts is left out: nothing in a reply may run one.
 */
function offered(
  app: string,
  listed: unknown[],
  log: (message: string) => void,
): OfferedTool[] {
  const tools: OfferedTool[] = [];
  for (const each of listed) {
    const parsed = listedTool.safeParse(each);
    if (!parsed.success) {
      log(`The Assistant dropped a malformed Tool of ${app}'s.`);
      continue;
    }
    const { name: tool, description, input, kind, holidays } = parsed.data;
    const name = offeredName(app, tool);
    if (name.length > toolNameLimit) {
      log(
        `The Assistant dropped ${app}'s Tool ${tool}: ${name} is over ${toolNameLimit} characters.`,
      );
      continue;
    }
    if (tools.some((earlier) => earlier.name === name)) {
      log(`The Assistant dropped ${app}'s second Tool named ${tool}.`);
      continue;
    }
    if (kind === "acts") continue;
    tools.push({ app, tool, name, description, input, holidays });
  }
  return tools;
}

export interface ToolGathererOptions {
  /** The Apps that offer Tools, by slug, in the order they're offered. */
  apps: readonly string[];
  /** How the Apps are reached. */
  client: AppTools;
  /** The server's clock. */
  now?: () => Date;
  /** How long a list is used before its App is asked again, in ms. */
  cacheMs?: number;
  /** How long a reply waits for the Apps' lists, in ms. */
  waitMs?: number;
  /** Told of each Tool dropped. */
  log?: (message: string) => void;
}

/**
 * Gathers the Apps' Tools for each reply, and keeps each App's list in this
 * server for about 5 minutes: one list for every User, since the Apps do
 * the refusing.
 */
export interface ToolGatherer {
  /**
   * The Tools for one reply. Every App whose list is older than the cache
   * allows is asked at once, with a credential of the reply's User, and
   * waited for {@link toolListWaitMs} at most. An App that doesn't answer
   * keeps its last known list; with none, it's left out. An App that
   * answers 404 serves no Tools, which counts as offering none. One that
   * answers 403 refuses this User, not the list every User shares: what's
   * known of it stays as it was, and the reply is told (`noAccess`).
   */
  gather(credentialFor: CredentialFor): Promise<GatheredTools>;
  /**
   * Has the App `app` asked again for the next reply, keeping its last
   * known list meanwhile: for a call to a Tool that has gone.
   */
  askAgain(app: string): void;
}

export function toolGatherer({
  apps,
  client,
  now = () => new Date(),
  cacheMs = toolListCacheMs,
  waitMs = toolListWaitMs,
  log = (message) => console.warn(message),
}: ToolGathererOptions): ToolGatherer {
  /** Each App's last known list, and when it was listed. */
  const known = new Map<string, { tools: OfferedTool[]; listed: number }>();
  /** The Apps in Maintenance when last asked for their list. */
  const inMaintenance = new Set<string>();

  /**
   * Asks `app` for its list, and keeps it if it answers one. An App that
   * refuses the User is added to `noAccess`.
   */
  async function ask(
    app: string,
    credentialFor: CredentialFor,
    signal: AbortSignal,
    noAccess: Set<string>,
  ): Promise<void> {
    const issued = await credentialFor(app);
    if (issued.kind !== "credential") return;
    const listed = await client.list(app, issued.credential, signal);
    if (listed.kind === "maintenance") inMaintenance.add(app);
    else if (!signal.aborted) inMaintenance.delete(app);
    if (listed.kind === "listed") {
      known.set(app, {
        tools: offered(app, listed.tools, log),
        listed: now().getTime(),
      });
    } else if (listed.kind === "no-such-tool") {
      known.set(app, { tools: [], listed: now().getTime() });
    } else if (listed.kind === "not-permitted") {
      noAccess.add(app);
    }
  }

  return {
    async gather(credentialFor) {
      const stale = apps.filter((app) => {
        const list = known.get(app);
        return !list || now().getTime() - list.listed >= cacheMs;
      });
      const noAccess = new Set<string>();
      if (stale.length > 0) {
        const waiting = new AbortController();
        const timer = setTimeout(() => waiting.abort(), waitMs);
        const asked = Promise.all(
          stale.map((app) =>
            ask(app, credentialFor, waiting.signal, noAccess).catch(
              (error: unknown) =>
                log(
                  `The Assistant couldn't ask ${app} for its Tools: ${String(error)}`,
                ),
            ),
          ),
        );
        try {
          // Not a moment longer, even for a client slow to give up.
          await Promise.race([
            asked,
            new Promise((resolve) =>
              waiting.signal.addEventListener("abort", resolve, { once: true }),
            ),
          ]);
        } finally {
          clearTimeout(timer);
        }
      }
      const leftOut = apps.filter((app) => !known.has(app));
      return {
        tools: apps.flatMap((app) => known.get(app)?.tools ?? []),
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

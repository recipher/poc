import {
  getImpersonation,
  getSid,
  getUser,
} from "@poc/auth/react-router.server";
import { findApp, unmigratedApplications } from "@poc/chrome/apps";
import {
  type PageViewedEvent,
  pageViewVias,
  shellDetailTypes,
  shellSource,
} from "@poc/events";
import type { Publisher } from "@poc/events/server";
import type { MiddlewareFunction, RouterContextProvider } from "react-router";
import { z } from "zod";

/** The most Page views one request may carry: the rest are dropped. */
export const maxPageViews = 50;

/** The longest Location kept, in bytes of UTF-8. */
const maxLocationBytes = 2048;

/** The longest title kept, in characters. */
const maxTitleLength = 512;

/** PutEvents takes at most 10 entries at a time. */
const chunkSize = 10;

/**
 * A Page view as the Shell's browser side sends it: everything a `Page
 * viewed` carries but what the server fills in from its own Session (`sid`,
 * User, Impersonator) and clock (`received`).
 */
const pageViewEntry = z.object({
  id: z.uuid(),
  revision: z.int().positive(),
  // An App's slug or, leaving the Shell, an Unmigrated Application's.
  app: z
    .string()
    .refine(
      (slug) =>
        findApp(slug) !== undefined ||
        unmigratedApplications.some((app) => app.slug === slug),
    ),
  // An App's path, search and hash, or an Unmigrated Application's address.
  location: z
    .string()
    .refine(
      (location) =>
        new TextEncoder().encode(location).length <= maxLocationBytes,
    ),
  title: z.string().max(maxTitleLength),
  via: z.enum(pageViewVias),
  tab: z.string().min(1).max(64),
  time: z.iso.datetime(),
});

export type PageViewEntry = z.infer<typeof pageViewEntry>;

/** Query parameters that may carry a credential, never kept (ADR 0037). */
const credential = /([?&#])(token|code|state|access_token|id_token)=[^&#]*/gi;

/**
 * `location` with every credential-like parameter's value replaced, in its
 * search and in a hash that holds parameters, as an OAuth hash does. The
 * rest is left exactly as it was.
 */
export function redact(location: string): string {
  return location.replace(credential, "$1$2=redacted");
}

/** The Session a request's Page views belong to, or none. */
function sessionOf(context: Readonly<RouterContextProvider>) {
  const sid = getSid(context);
  if (!sid) return undefined;
  return {
    sid,
    user: getUser(context).id,
    impersonator: getImpersonation(context).impersonator?.id ?? null,
  };
}

/** The well-formed Page views in `body`, up to the 50th entry. */
function entriesIn(body: string): PageViewEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.slice(0, maxPageViews).flatMap((each: unknown) => {
    const result = pageViewEntry.safeParse(each);
    return result.success ? [result.data] : [];
  });
}

export interface PageViewsOptions {
  /** Where `Page viewed` Events go: the stage's Bus. */
  publisher: Publisher<PageViewedEvent>;
  /** The server's clock, for `received`. */
  now?: () => Date;
  /**
   * The Shell's own public URL, its `SHELL_URL`: the only origin Page views
   * are taken from. Unset, none are.
   */
  shellUrl?: string;
}

/**
 * Whether `request` comes from a page on the Shell's own origin, as the
 * Shell's browser side and a Bridged Shell (framed from the Shell's origin)
 * both are. It reads `Origin`, which every browser sends on a POST, against
 * the Shell's public URL rather than the request's, which behind CloudFront
 * isn't the public one. A missing `Origin` is refused.
 */
function fromShell(request: Request, shellUrl: string | undefined): boolean {
  const origin = request.headers.get("Origin");
  return (
    origin !== null &&
    shellUrl !== undefined &&
    origin === new URL(shellUrl).origin
  );
}

/**
 * The Page views endpoint's action (ADR 0037): takes a batch of Page views
 * from the Shell's browser side and puts each on the Bus as `Page viewed`,
 * with the Session, User and Impersonator from the Shell's own Session.
 *
 * Recording is best-effort, so it always answers 204: a request without a
 * live Session is dropped; one not from the Shell's own origin (a cross-site
 * POST carrying the User's cookies) is dropped alike, with only a warning,
 * so there's nothing to probe; malformed entries are dropped one by one; and
 * a refused or failed `PutEvents` is only logged, with no retry or outbox.
 * It waits for `PutEvents`, 10 at a time, before answering.
 */
export function pageViewsAction({
  publisher,
  now = () => new Date(),
  shellUrl = process.env.SHELL_URL,
}: PageViewsOptions) {
  return async ({
    request,
    context,
  }: {
    request: Request;
    context: Readonly<RouterContextProvider>;
  }): Promise<Response> => {
    const session = sessionOf(context);
    if (session && !fromShell(request, shellUrl)) {
      console.warn("Page views dropped: not from the Shell's origin");
    } else if (session) {
      const received = now().toISOString();
      const events = entriesIn(await request.text()).map(
        (entry): PageViewedEvent => ({
          source: shellSource,
          detailType: shellDetailTypes.pageViewed,
          detail: {
            ...entry,
            location: redact(entry.location),
            ...session,
            received,
          },
        }),
      );
      await publish(publisher, events);
    }
    return new Response(null, { status: 204 });
  };
}

/** Puts `events` on the Bus 10 at a time, logging what fails. */
async function publish(
  publisher: Publisher<PageViewedEvent>,
  events: PageViewedEvent[],
): Promise<void> {
  const chunks: PageViewedEvent[][] = [];
  for (let start = 0; start < events.length; start += chunkSize) {
    chunks.push(events.slice(start, start + chunkSize));
  }
  const results = await Promise.allSettled(
    chunks.map((chunk) => publisher.publish(chunk)),
  );
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("Page views weren't put on the Bus:", result.reason);
    }
  }
}

/**
 * `auth`'s middleware, except that a signed-out request to `path` goes on to
 * its route with no Session in context, rather than to sign-in: the Page
 * views endpoint answers 204 to it, since a beacon can't follow a redirect
 * and a lost Page view is acceptable. Anywhere else, and signed in, it's the
 * auth middleware unchanged.
 */
export function passSignedOutAt(
  path: string,
  middleware: (
    ...args: Parameters<MiddlewareFunction<Response>>
  ) => ReturnType<MiddlewareFunction<Response>>,
): MiddlewareFunction<Response> {
  return async (args, next) => {
    if (args.url.pathname !== path) return middleware(args, next);
    let passed = false;
    const response = await middleware(args, () => {
      passed = true;
      return next();
    });
    return passed ? response : next();
  };
}

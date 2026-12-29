import {
  getImpersonation,
  getSid,
  getUser,
} from "@poc/auth/react-router.server";
import { fromOrigin } from "@poc/auth/origin";
import { findApp, findUnmigrated } from "@poc/chrome/apps";
import {
  type PageViewedEvent,
  pageViewVias,
  shellDetailTypes,
  shellSource,
} from "@poc/events";
import type { Publisher } from "@poc/events/server";
import type { MiddlewareFunction, RouterContextProvider } from "react-router";
import { z } from "zod";

export const maxPageViews = 50;

/** UTF-8 bytes. */
const maxLocationBytes = 2048;

const maxTitleLength = 512;

/** EventBridge PutEvents takes at most 10 entries per call. */
const chunkSize = 10;

const pageViewEntry = z.object({
  id: z.uuid(),
  revision: z.int().positive(),
  app: z
    .string()
    .refine(
      (slug) =>
        findApp(slug) !== undefined || findUnmigrated(slug) !== undefined,
    ),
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

export function redact(location: string): string {
  return location.replace(credential, "$1$2=redacted");
}

function sessionOf(context: Readonly<RouterContextProvider>) {
  const sid = getSid(context);
  if (!sid) return undefined;
  return {
    sid,
    user: getUser(context).id,
    impersonator: getImpersonation(context).impersonator?.id ?? null,
  };
}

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
  publisher: Publisher<PageViewedEvent>;
  now?: () => Date;
  /** The only origin Page views are accepted from (`SHELL_URL`); unset accepts none. */
  shellUrl?: string;
}

/**
 * Best-effort Page views endpoint (ADR 0037): always answers 204 so there is
 * nothing to probe (signed-out, cross-origin, malformed, and failed `PutEvents`
 * requests are silently dropped/logged). A signed-in cross-origin one has
 * already been refused by sign-in, so comes here with no Session
 * (`passSignedOutAt`): the check here is a second defence.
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
    if (session && !fromOrigin(request, shellUrl)) {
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
 * and a lost Page view is acceptable. So does a signed-in one the auth
 * middleware refuses, as not from the Shell's own origin: with no Session in
 * context it's dropped alike. Anywhere else, and signed in, it's the auth
 * middleware unchanged.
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

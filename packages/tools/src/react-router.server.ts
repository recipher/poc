// `@poc/tools/react-router.server`: an App's two tool endpoints, for a React
// Router App. Server-only.

import {
  type CheckedCredential,
  impersonationContext,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { FgaUnavailable } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";
import {
  createContext,
  type MiddlewareFunction,
  type RouterContextProvider,
} from "react-router";

import {
  askedOf,
  callStepOf,
  credentialHeader,
  isToolPath,
  loggedOutOfDate,
  logToolCall,
  rowCount,
  type ToolAnswer,
  type ToolCall,
  type ToolCallLog,
  type ToolError,
} from "./envelope.ts";
import { mayUseTools } from "./gate.ts";
import { type AnyTool, callTool, listTools } from "./tool.ts";

/** A tool endpoint's answer: JSON, never cached. */
function json(body: unknown, status = 200, headers?: HeadersInit): Response {
  const all = new Headers(headers);
  all.set("Cache-Control", "no-store");
  return Response.json(body, { status, headers: all });
}

function refusedWith(
  status: number,
  error: ToolError,
  headers?: HeadersInit,
): Response {
  return json(error, status, headers);
}

const unavailable = () => refusedWith(503, { error: "unavailable" });

const noCredential = () => refusedWith(401, { error: "credential" });

/**
 * Whether this request's User came from the credential. Only the wrapped
 * sign-in sets it, having checked one, so a request that reached a tool
 * endpoint's route any other way (by a Session, down the pages' branch) is
 * refused by the route itself.
 */
const credentialCheckedContext = createContext(false);

/**
 * Whether this request's credential may run a Tool that acts. Only the
 * wrapped sign-in sets it, from what the credential's check found.
 */
const mayActContext = createContext(false);

/**
 * Whether `checked` is the Shell's credential, the only kind that may act:
 * its check alone gives a `sid`, from the Session whose User confirms an
 * action, and never says it's from elsewhere. The gateway's only reads (ADR
 * 0101), and so does one that can't be told.
 */
const mayAct = (checked: CheckedCredential & { kind: "user" }): boolean =>
  !checked.from && !!checked.sid;

/** The running endpoint's body: a call with no `input` for one that isn't JSON. */
async function callOf(request: Request): Promise<ToolCall> {
  try {
    const call = (await request.json()) as ToolCall | null;
    return call !== null && typeof call === "object" ? call : {};
  } catch {
    return {};
  }
}

/**
 * An App's two tool endpoints: its Tools listed at `GET /tools` and run at
 * `POST /tools/<name>`, as the envelope says, accepting only the credential,
 * the Shell's (ADR 0091) or the MCP gateway's (ADR 0101). A Tool that acts
 * runs the half the call's `step` names, and its `do` only with the call's
 * `key` and `fingerprint` (`callTool`). With the gateway's credential, only
 * a Tool that reads runs, and only without a step.
 *
 * The App's root middleware stays as it is, with three of its entries
 * wrapped, so that at a tool endpoint (`isToolPath`), and nowhere else:
 *
 * - `maintenance(auth.maintenanceMiddleware)` answers Maintenance as the
 *   envelope's marked 503, not the page;
 * - `signIn(auth.middleware)` checks the credential in place of sign-in,
 *   and puts its User, `sid` and Impersonation in context as sign-in would,
 *   so the middleware after it (the asker, the App's data) and the Tools
 *   see the same request a page's loader does. A Session cookie is never
 *   read there;
 * - `gate(appGate(…))` asks the tool gate, `can_use_tools`, in place of the
 *   App gate's `can_view`.
 *
 * Two resource routes serve them: `route("tools", …)` exporting
 * `export const loader = tools.list.loader;` and `route("tools/:name", …)`
 * exporting `export const action = tools.run.action;` (React Router can't
 * strip a destructured export). Each answers 401 itself unless the wrapped
 * sign-in checked a credential for the request, whatever path reached it.
 *
 * `context` gives the Tools what the App hands them, from the request's
 * context: its data, read as the User, and their asker. `log` is told why a
 * credential was refused, never the credential. `logCall` is told of each
 * call that reached a Tool: what `ToolCallLog` holds, never its input or
 * result.
 */
export function toolEndpoints<Context>({
  slug,
  tools,
  checkCredential,
  context: toolContext,
  log = (message) => console.warn(message),
  logCall = (entry) => logToolCall(entry),
}: {
  slug: string;
  tools: readonly AnyTool<Context>[];
  checkCredential: (credential: string) => Promise<CheckedCredential>;
  context: (context: Readonly<RouterContextProvider>) => Context;
  log?: (message: string) => void;
  logCall?: (entry: ToolCallLog) => void;
}) {
  type Middleware = MiddlewareFunction<Response>;
  // Fails as the server starts, not at the first listing.
  const listing = listTools(tools);

  /**
   * `tools` at a tool endpoint, `pages` anywhere else. By the request's own
   * path: `url` has lost the `.data` that makes a request one for a page's
   * data.
   */
  const atToolEndpoints =
    (tools: Middleware) =>
    (pages: Middleware): Middleware =>
    (args, next) =>
      isToolPath(new URL(args.request.url).pathname)
        ? tools(args, next)
        : pages(args, next);

  return {
    /** Wraps the Maintenance middleware (see {@link toolEndpoints}). */
    maintenance: (pages: Middleware): Middleware =>
      atToolEndpoints(async (args, next) => {
        let open = false;
        const response = await pages(args, () => {
          open = true;
          return next();
        });
        if (open || !response) return response;
        const retryAfter = response.headers.get("Retry-After");
        return refusedWith(
          503,
          { error: "maintenance", maintenance: true },
          retryAfter ? { "Retry-After": retryAfter } : undefined,
        );
      })(pages),

    /** Wraps the sign-in middleware (see {@link toolEndpoints}). */
    signIn: atToolEndpoints(async ({ request, context }, next) => {
      const credential = request.headers.get(credentialHeader);
      if (!credential) return noCredential();
      const checked = await checkCredential(credential);
      if (checked.kind === "refused") {
        log(`${slug}'s Tools refused a credential: ${checked.reason}.`);
        // The App's or the platform's trouble, not the credential's: the
        // User needn't sign in again.
        return checked.reason === "unavailable" ||
          checked.reason === "not-configured"
          ? unavailable()
          : noCredential();
      }
      context.set(credentialCheckedContext, true);
      context.set(mayActContext, mayAct(checked));
      context.set(userContext, checked.user);
      // None from the gateway, which calls for no Session (ADR 0101).
      context.set(sidContext, checked.sid ?? null);
      context.set(impersonationContext, {
        offered: false,
        impersonator: checked.impersonator,
      });
      return next();
    }),

    /** Wraps the App gate (see {@link toolEndpoints}). */
    gate: atToolEndpoints(async ({ context }, next) => {
      let permitted: boolean;
      try {
        permitted = await mayUseTools(context.get(fgaContext), slug);
      } catch (error) {
        if (!(error instanceof FgaUnavailable)) throw error;
        return unavailable();
      }
      return permitted ? next() : refusedWith(403, { error: "not_permitted" });
    }),

    /** The listing endpoint's route module. */
    list: {
      loader: ({
        context,
      }: {
        context: Readonly<RouterContextProvider>;
      }): Response =>
        context.get(credentialCheckedContext) ? json(listing) : noCredential(),
    },

    /** The running endpoint's route module. */
    run: {
      action: async ({
        request,
        params,
        context,
      }: {
        request: Request;
        params: { name?: string };
        context: Readonly<RouterContextProvider>;
      }): Promise<Response> => {
        if (!context.get(credentialCheckedContext)) return noCredential();
        const name = params.name ?? "";
        const call = await callOf(request);
        const step = callStepOf(call);
        const started = performance.now();
        const logged = (outcome: string, rows?: number) =>
          logCall({
            tool: name,
            app: slug,
            sub: context.get(userContext).id,
            ...askedOf(call),
            ms: Math.round(performance.now() - started),
            outcome,
            ...(rows !== undefined && { rows }),
          });
        try {
          const called = await callTool(
            tools,
            name,
            call.input,
            toolContext(context),
            step,
            { onlyReads: !context.get(mayActContext) },
          );
          if (called.kind === "no_such_tool") {
            logged("no_such_tool");
            return refusedWith(404, { error: "no_such_tool" });
          }
          if (called.kind === "refusal") {
            logged(called.refusal.reason);
            return json({ refusal: called.refusal } satisfies ToolAnswer);
          }
          if (called.kind === "proposal") {
            // At `do`, what it would do now isn't what was confirmed.
            logged(step.step === "do" ? loggedOutOfDate : "proposal");
            return json({ proposal: called.proposal } satisfies ToolAnswer);
          }
          logged("result", rowCount(called.result));
          return json({ result: called.result } satisfies ToolAnswer);
        } catch (error) {
          if (!(error instanceof FgaUnavailable)) {
            logged("error");
            throw error;
          }
          logged("unavailable");
          return unavailable();
        }
      },
    },
  };
}

import { decodeJwt } from "jose";

import { fitToLog } from "@poc/tools";

import { readScope } from "./contract.ts";
import type { LogLine } from "./log.ts";

/**
 * How long Auth0 is given to swap a token, in ms: the trial's slowest took
 * 1.9 s.
 */
const swapWaitMs = 5_000;

/**
 * How long before its own expiry a swapped token is given up, in seconds:
 * an App still has to start and check it.
 */
const spareSeconds = 30;

/**
 * How long Auth0 isn't asked again after a swap failed, in seconds: for that
 * token, or, where it said there were too many (a 429), for any.
 */
const backOffSeconds = 10;

/** The gateway's client at Auth0, and what it swaps for, as `GatewayAuth` has them. */
export interface GatewayAuth {
  clientId: string;
  clientSecret: string;
  /** The identifier of the API that stands for the Apps' tool endpoints. */
  audience: string;
}

/**
 * Swaps an External agent's checked token, good until `expiresAt` (in
 * seconds since the epoch), for one the Apps accept: none if Auth0 didn't.
 * Never rejects.
 */
export type TokenSwap = (
  token: string,
  expiresAt: number,
) => Promise<string | undefined>;

/** A swap, under way, done or failed, and when it's let go of, as `expiresAt` is. */
interface Kept {
  swapped: Promise<string | undefined>;
  until: number;
}

/**
 * Auth0's on-behalf-of exchange (ADR 0101). A swapped token is kept, in this
 * server's memory alone, under the exact token it was swapped from, and
 * never past either one's expiry. A swap that failed is kept too, briefly, so
 * that a looping agent, or a listing that asks for every App, doesn't have
 * Auth0 asked each time.
 */
export function tokenSwap({
  issuer,
  auth,
  fetch = globalThis.fetch,
  log,
}: {
  issuer: string;
  auth: GatewayAuth;
  fetch?: typeof globalThis.fetch;
  log: (line: LogLine) => void;
}): TokenSwap {
  /** By the token swapped, and shared by the calls that wait on one swap. */
  const kept = new Map<string, Kept>();
  /** When Auth0 may be asked again, after a 429, as `expiresAt` is. */
  let resumesAt = 0;

  /** The swapped token, or what failed, in words fit to log. */
  async function exchange(
    token: string,
  ): Promise<
    | { swapped: string; expiresAt: number }
    | { failure: string; tooMany?: boolean }
  > {
    let response: Response;
    let body: { access_token?: unknown; error?: unknown };
    try {
      response = await fetch(new URL("oauth/token", issuer), {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
          client_id: auth.clientId,
          client_secret: auth.clientSecret,
          subject_token: token,
          subject_token_type: "urn:ietf:params:oauth:token-type:access_token",
          requested_token_type: "urn:ietf:params:oauth:token-type:access_token",
          audience: auth.audience,
          scope: readScope,
        }),
        redirect: "error",
        signal: AbortSignal.timeout(swapWaitMs),
      });
    } catch (error) {
      const { name } = error as Error;
      return { failure: name === "TimeoutError" ? "timeout" : "network" };
    }
    try {
      body = (await response.json()) as typeof body;
    } catch {
      body = {};
    }
    if (!response.ok) {
      // Auth0's code for it. Never its description, which is free text.
      const code = fitToLog(body?.error) ? `: ${body.error}` : "";
      return {
        failure: `status ${response.status}${code}`,
        tooMany: response.status === 429,
      };
    }
    try {
      const swapped = body.access_token as string;
      return { swapped, expiresAt: decodeJwt(swapped).exp ?? 0 };
    } catch {
      return { failure: "unreadable" };
    }
  }

  return async (token, expiresAt) => {
    const now = Date.now() / 1000;
    for (const [each, { until }] of kept) {
      if (until <= now) kept.delete(each);
    }
    const held = kept.get(token);
    if (held) return held.swapped;
    if (now < resumesAt) return undefined;

    const started = performance.now();
    const entry: Kept = {
      until: expiresAt,
      swapped: exchange(token).then((exchanged) => {
        const ms = Math.round(performance.now() - started);
        if ("failure" in exchanged) {
          log({ event: "token_swap", ms, failure: exchanged.failure });
          entry.until = Date.now() / 1000 + backOffSeconds;
          if (exchanged.tooMany) resumesAt = entry.until;
          return undefined;
        }
        log({ event: "token_swap", ms });
        entry.until = Math.min(expiresAt, exchanged.expiresAt - spareSeconds);
        return exchanged.swapped;
      }),
    };
    kept.set(token, entry);
    return entry.swapped;
  };
}

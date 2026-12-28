import { getUser } from "@poc/auth/react-router.server";
import { credentialHeader } from "@poc/tools";
import type { MiddlewareFunction } from "react-router";

import { recordUse } from "../data/people.server";
import { filesDb } from "./db.server";

/**
 * Keeps the request's User as a person who has used Files (`recordUse`),
 * before any loader or action runs. The root puts it after the App gate, so
 * nobody refused is kept, and `/auth/*`, which has no User yet, goes through.
 * A Tool's call keeps nobody: an External agent's knows their email but not
 * their name (ADR 0101), so it would put the one in place of the other.
 */
export const recordsUse =
  (): MiddlewareFunction<Response> =>
  async ({ url, request, context }, next) => {
    if (
      !url.pathname.startsWith("/auth/") &&
      !request.headers.has(credentialHeader)
    ) {
      await recordUse(filesDb(), getUser(context));
    }
    return next();
  };

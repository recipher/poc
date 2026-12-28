import { getUser } from "@poc/auth/react-router.server";
import type { MiddlewareFunction } from "react-router";

import { recordUse } from "../data/people.server";
import { filesDb } from "./db.server";

/**
 * Keeps the request's User as a person who has used Files (`recordUse`),
 * before any loader or action runs. The root puts it after the App gate, so
 * nobody refused is kept, and `/auth/*`, which has no User yet, goes through.
 */
export const recordsUse =
  (): MiddlewareFunction<Response> =>
  async ({ url, context }, next) => {
    if (!url.pathname.startsWith("/auth/")) {
      await recordUse(filesDb(), getUser(context));
    }
    return next();
  };

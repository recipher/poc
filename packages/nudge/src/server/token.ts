import { createHmac, timingSafeEqual } from "node:crypto";

import { isNudgingApp, type NudgingApp } from "../index.ts";

/** How long a token lets a page connect: about 15 minutes. */
export const tokenLifetime = 15 * 60 * 1000;

/**
 * A token for one App's pages to connect and hear its Nudges, signed with
 * the stage's secret: `<payload>.<signature>`, both base64url, the payload
 * `{ app, exp }`. Minted by the App's server for a live Session only.
 */
export function mintToken({
  app,
  secret,
  now = Date.now(),
}: {
  app: NudgingApp;
  secret: string;
  now?: number;
}): string {
  const payload = Buffer.from(
    JSON.stringify({ app, exp: now + tokenLifetime }),
  ).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

/**
 * The App a token names, if it's signed with `secret`, unexpired at `now`,
 * and names an App that nudges. Throws otherwise.
 */
export function verifyToken(
  token: string,
  { secret, now = Date.now() }: { secret: string; now?: number },
): NudgingApp {
  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length > 0) {
    throw new Error("A Nudge token is malformed");
  }
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    throw new Error("A Nudge token's signature doesn't match");
  }
  const { app, exp } = JSON.parse(
    Buffer.from(payload, "base64url").toString(),
  ) as { app?: unknown; exp?: unknown };
  if (typeof exp !== "number" || exp <= now) {
    throw new Error("A Nudge token has expired");
  }
  if (!isNudgingApp(app)) {
    throw new Error(`A Nudge token names an App that doesn't nudge: ${app}`);
  }
  return app;
}

function sign(payload: string, secret: string) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

import { type CookieJar, cookieHandler } from "./cookies";
import { loopGuardSeconds } from "./lifetimes";

/**
 * The loop guard: remembers a top-level sign-in for a minute, in a cookie of
 * its own, with where it came back to. A silent sign-in Auth0 refuses within
 * that minute would only loop, so the callback offers a Sign in button
 * instead of asking the parent again.
 */
export function createLoopGuard(cookie: string, secure: boolean) {
  return {
    /** After a top-level sign-in that came back to `returnTo`. */
    arm(returnTo: string, jar: CookieJar) {
      const value = JSON.stringify({ at: Date.now(), returnTo });
      cookieHandler.setCookie(
        cookie,
        encodeURIComponent(value),
        {
          path: "/",
          maxAge: loopGuardSeconds,
          httpOnly: true,
          sameSite: "lax",
          secure,
        },
        jar,
      );
    },

    /** Where the last minute's top-level sign-in came back to, if any. */
    armedFor(jar: CookieJar): string | undefined {
      try {
        const { at, returnTo } = JSON.parse(
          decodeURIComponent(jar.cookies[cookie] ?? ""),
        );
        const recent =
          typeof at === "number" && Date.now() - at < loopGuardSeconds * 1000;
        return recent && typeof returnTo === "string" ? returnTo : undefined;
      } catch {
        return undefined;
      }
    },
  };
}

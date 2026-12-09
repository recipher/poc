import type {
  CookieHandler,
  CookieSerializeOptions,
} from "@auth0/auth0-server-js";

/**
 * What `auth0-server-js`'s stores read and write cookies through, per
 * request: the request's cookies in, `Set-Cookie` headers out.
 */
export type CookieJar = {
  cookies: Record<string, string>;
  setCookies: string[];
  /**
   * The sign-in this request starts or finishes, by the `state` it carries
   * to Auth0 and back: which transaction cookie is its own.
   */
  transaction?: string;
};

export function readCookies(request: Request): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const pair of (request.headers.get("Cookie") ?? "").split(";")) {
    const at = pair.indexOf("=");
    if (at < 0) continue;
    const name = pair.slice(0, at).trim();
    if (name && !(name in cookies)) cookies[name] = pair.slice(at + 1).trim();
  }
  return cookies;
}

function serialize(
  name: string,
  value: string,
  options: CookieSerializeOptions = {},
) {
  const parts = [`${name}=${value}`];
  parts.push(`Path=${options.path ?? "/"}`);
  if (options.maxAge !== undefined) parts.push(`Max-Age=${options.maxAge}`);
  if (options.domain) parts.push(`Domain=${options.domain}`);
  if (options.httpOnly) parts.push("HttpOnly");
  if (options.secure) parts.push("Secure");
  if (options.sameSite) {
    const sameSite = String(options.sameSite);
    parts.push(`SameSite=${sameSite[0].toUpperCase()}${sameSite.slice(1)}`);
  }
  return parts.join("; ");
}

export const cookieHandler: CookieHandler<CookieJar> = {
  getCookie: (name, jar) => jar?.cookies[name],
  getCookies: (jar) => ({ ...jar?.cookies }),
  setCookie(name, value, options, jar) {
    jar?.setCookies.push(serialize(name, value, options));
  },
  deleteCookie(name, jar, options) {
    jar?.setCookies.push(serialize(name, "", { ...options, maxAge: 0 }));
  },
};

/** The name of `name`'s `SameSite=None` copy (see `withFramedCopies`). */
export function framedCopyOf(name: string) {
  return `${name}_framed`;
}

/**
 * `cookieHandler`, keeping a `SameSite=None; Secure` copy of each cookie
 * `isCopied` picks beside the original, and reading the copy when a request carries
 * only that. They're the cookies a framed callback reads, which arrives on a
 * redirect from Auth0. Where Auth0 is cross-site (dev's `<tenant>.auth0.com`),
 * Firefox withholds the original's `SameSite=Lax` from that redirect even
 * though the frame and the Shell are same-site, while WebKit drops a `Secure`
 * cookie over http, so neither works alone in every browser. Chrome and
 * Firefox keep `Secure` cookies over http on `*.localhost`.
 */
export function withFramedCopies(
  isCopied: (name: string) => boolean,
): CookieHandler<CookieJar> {
  const framed = (options: CookieSerializeOptions = {}) => ({
    ...options,
    sameSite: "none" as const,
    secure: true,
  });
  return {
    getCookie: (name, jar) =>
      cookieHandler.getCookie(name, jar) ??
      (isCopied(name)
        ? cookieHandler.getCookie(framedCopyOf(name), jar)
        : undefined),
    getCookies: cookieHandler.getCookies,
    setCookie(name, value, options, jar) {
      cookieHandler.setCookie(name, value, options, jar);
      if (isCopied(name)) {
        cookieHandler.setCookie(
          framedCopyOf(name),
          value,
          framed(options),
          jar,
        );
      }
    },
    deleteCookie(name, jar, options) {
      cookieHandler.deleteCookie(name, jar, options);
      if (isCopied(name)) {
        cookieHandler.deleteCookie(framedCopyOf(name), jar, framed(options));
      }
    },
  };
}

/** A request's jar: its cookies, and none set yet. */
export function newJar(request: Request): CookieJar {
  return { cookies: readCookies(request), setCookies: [] };
}

/** `response`, with the cookies the stores set along the way. */
export function withCookies(response: Response, jar: CookieJar) {
  for (const cookie of jar.setCookies) {
    response.headers.append("Set-Cookie", cookie);
  }
  return response;
}

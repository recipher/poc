/**
 * A message of any `type`, including types added later: what every message
 * between the Shell and an App is.
 */
export function isTypedMessage(
  data: unknown,
): data is { type: string } & Record<string, unknown> {
  return (
    typeof data === "object" &&
    data !== null &&
    typeof (data as Record<string, unknown>).type === "string"
  );
}

/** The `type` of a {@link LocationMessage}. */
export const locationType = "poc:location";

/**
 * What a framed app sends its parent after each navigation, so the shell can
 * mirror the app's location and title in its own address bar.
 */
export interface LocationMessage {
  type: typeof locationType;
  path: string;
  search: string;
  hash: string;
  title: string;
}

export function locationMessage(
  location: { pathname: string; search: string; hash: string },
  title: string,
): LocationMessage {
  return {
    type: locationType,
    path: location.pathname,
    search: location.search,
    hash: location.hash,
    title,
  };
}

export function isLocationMessage(data: unknown): data is LocationMessage {
  return (
    isTypedMessage(data) &&
    data.type === locationType &&
    ["path", "search", "hash", "title"].every(
      (key) => typeof data[key] === "string",
    )
  );
}

/** The `type` of a {@link SignInRequired}. */
export const signInRequiredType = "poc:sign-in-required";

/**
 * What a framed sign-in callback sends its parent when signing in silently
 * failed, asking it to sign in at the top level instead (ADR 0004). `client`
 * is whose sign-in failed: an App's, or a Bridged Shell's own. `path` and
 * `search` are the Location to come back to: where the User was going, which
 * isn't yet what the Shell's address shows.
 */
export interface SignInRequired {
  type: typeof signInRequiredType;
  client: "app" | "shell";
  path: string;
  search: string;
}

/** Where every package (`@poc/auth`) starts signing in. */
export const signInPath = "/auth/login";

/**
 * {@link signInUrl} up to its encoded `returnTo`, for scripts that add
 * `returnTo` in the browser.
 */
export const signInUrlPrefix = `${signInPath}?returnTo=`;

/**
 * A sign-in at the package on `origin` (`""` for this package's own),
 * coming back to `returnTo`: how the shell and the bridge answer a
 * {@link SignInRequired}, and where `@poc/auth` sends a signed-out page.
 */
export function signInUrl(origin: string, returnTo: string): string {
  return `${origin}${signInUrlPrefix}${encodeURIComponent(returnTo)}`;
}

/** The {@link SignInRequired} for a sign-in that was coming back to `returnTo`. */
export function signInRequired(
  client: SignInRequired["client"],
  returnTo: string,
): SignInRequired {
  const { pathname, search } = new URL(returnTo);
  return { type: signInRequiredType, client, path: pathname, search };
}

export function isSignInRequired(data: unknown): data is SignInRequired {
  return (
    isTypedMessage(data) &&
    data.type === signInRequiredType &&
    (data.client === "app" || data.client === "shell") &&
    typeof data.path === "string" &&
    typeof data.search === "string"
  );
}

/** The `type` of a {@link SignOutRequired}. */
export const signOutRequiredType = "poc:sign-out-required";

/**
 * What a framed sign-in callback sends its parent when Auth0 signed it in to
 * a Session that was signed out (an abandoned sign-out, ADR 0005), so the top
 * window finishes the sign-out at Auth0. A Bridged Shell passes it up to its
 * Bridge.
 */
export interface SignOutRequired {
  type: typeof signOutRequiredType;
}

export const signOutRequired: SignOutRequired = { type: signOutRequiredType };

export function isSignOutRequired(data: unknown): data is SignOutRequired {
  return isTypedMessage(data) && data.type === signOutRequiredType;
}

/**
 * What the shell sends its framed app once it's listening, so it hears the
 * app's location even if the app first reported it before then.
 */
export interface ReportRequest {
  type: "poc:report-location";
}

export const reportRequest: ReportRequest = { type: "poc:report-location" };

export function isReportRequest(data: unknown): data is ReportRequest {
  return isTypedMessage(data) && data.type === reportRequest.type;
}

/** The two themes a page can show: `@poc/ui`'s light tokens or its dark ones. */
export type Theme = "light" | "dark";

/** The `type` of a {@link ThemeMessage}. */
export const themeType = "poc:theme";

/**
 * What the Shell sends the App in its frame so that it shows the Shell's theme (ADR
 * 0007): the theme chosen, or `null` to follow the system. Sent when the App
 * first speaks and whenever the Shell's shown or chosen theme changes.
 */
export interface ThemeMessage {
  type: typeof themeType;
  theme: Theme | null;
}

export function themeMessage(theme: ThemeMessage["theme"]): ThemeMessage {
  return { type: themeType, theme };
}

export function isThemeMessage(data: unknown): data is ThemeMessage {
  return (
    isTypedMessage(data) &&
    data.type === themeType &&
    (data.theme === "light" || data.theme === "dark" || data.theme === null)
  );
}

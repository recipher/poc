export function isTypedMessage(
  data: unknown,
): data is { type: string } & Record<string, unknown> {
  return (
    typeof data === "object" &&
    data !== null &&
    typeof (data as Record<string, unknown>).type === "string"
  );
}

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

export const signInPath = "/auth/login";

export const signInUrlPrefix = `${signInPath}?returnTo=`;

export function signInUrl(origin: string, returnTo: string): string {
  return `${origin}${signInUrlPrefix}${encodeURIComponent(returnTo)}`;
}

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
 * app's location even if the app first reported it before then. `navigate`
 * flags that the Shell carries out a {@link NavigateMessage}: a Shell from
 * before them sends no flag, so the App's links follow their `href` instead.
 */
export interface ReportRequest {
  type: "poc:report-location";
  navigate?: true;
}

export const reportRequest: ReportRequest = {
  type: "poc:report-location",
  navigate: true,
};

export function isReportRequest(data: unknown): data is ReportRequest {
  return isTypedMessage(data) && data.type === reportRequest.type;
}

export const navigateType = "poc:navigate";

/**
 * A Navigation request: what a framed App sends the Shell when the User
 * follows its link to a Location in the App at `slug`, so the Shell shows it
 * without reloading. The Shell builds the Shell URL itself, from a slug it
 * knows and a path on its own origin, so the App can't send it elsewhere.
 */
export interface NavigateMessage {
  type: typeof navigateType;
  slug: string;
  path: string;
  search: string;
  hash: string;
}

export function navigateMessage(slug: string, to: string): NavigateMessage {
  const hashAt = to.indexOf("#");
  const hash = hashAt === -1 ? "" : to.slice(hashAt);
  const rest = hashAt === -1 ? to : to.slice(0, hashAt);
  const searchAt = rest.indexOf("?");
  const search = searchAt === -1 ? "" : rest.slice(searchAt);
  const path = searchAt === -1 ? rest : rest.slice(0, searchAt);
  return { type: navigateType, slug, path, search, hash };
}

/**
 * The parts of a well-formed {@link NavigateMessage}, as patterns: its path
 * starts with a single `/` (not `//` or `/\`, which a browser reads as
 * another host), its search with `?` and its hash with `#`, each if present.
 * Strings, so the Bridge's self-contained script can take them too.
 */
export const navigatePatterns = {
  path: "^/(?![/\\\\])",
  search: "^(\\?|$)",
  hash: "^(#|$)",
} as const;

export function isNavigateMessage(data: unknown): data is NavigateMessage {
  return (
    isTypedMessage(data) &&
    data.type === navigateType &&
    typeof data.slug === "string" &&
    typeof data.path === "string" &&
    new RegExp(navigatePatterns.path).test(data.path) &&
    typeof data.search === "string" &&
    new RegExp(navigatePatterns.search).test(data.search) &&
    typeof data.hash === "string" &&
    new RegExp(navigatePatterns.hash).test(data.hash)
  );
}

export type Theme = "light" | "dark";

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

const leaveWarningType = "poc:leave-warning";

/**
 * What a framed App sends the Shell when it comes to have something the User
 * would lose by leaving it, or no longer has, so the Shell asks before it
 * navigates away or replaces the frame: a browser fires no `beforeunload` in
 * a frame that's removed. `message` says in plain text what would be lost;
 * without one, the Shell uses words of its own. An App that never sends it is
 * left without asking.
 */
export interface LeaveWarningMessage {
  type: typeof leaveWarningType;
  active: boolean;
  message?: string;
}

export function leaveWarningMessage(
  active: boolean,
  message?: string,
): LeaveWarningMessage {
  return {
    type: leaveWarningType,
    active,
    ...(message !== undefined && { message }),
  };
}

export function isLeaveWarningMessage(
  data: unknown,
): data is LeaveWarningMessage {
  return (
    isTypedMessage(data) &&
    data.type === leaveWarningType &&
    typeof data.active === "boolean" &&
    (data.message === undefined || typeof data.message === "string")
  );
}

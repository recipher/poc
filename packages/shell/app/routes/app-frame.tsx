import { findApp } from "@poc/chrome/apps";
import { LoadingPage } from "@poc/chrome/components/loading-page";
import { mayView } from "@poc/fga/react-router.server";
import { useTheme } from "@poc/chrome/theme";
import { signInUrl } from "@poc/frame/message";
import {
  useFrameLeaveWarning,
  useFrameLocation,
  useFrameTheme,
  useNavigateRequest,
  useSignInRequired,
  useSignOutRequired,
} from "@poc/frame/receive";
import {
  isBridged,
  shellParam,
  shellPath,
  withoutShellParam,
  withShellParam,
} from "@poc/frame/shell";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  data,
  type Location,
  type NavigationType,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router";

import { LeaveDialog } from "../components/leave-dialog";
import { frameSrc } from "../lib/apps";
import { useFrameLoading } from "../lib/frame-loading";
import { type Arrival, recordPageView } from "../lib/page-views";
import { appUrl } from "../lib/apps.server";
import { auth } from "../lib/auth.server";

import type { Route } from "./+types/app-frame";

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const app = findApp(params.app);
  if (!app) throw data(null, { status: 404 });
  // A gated App FGA says the User may not view (ADR 0036) is as missing as
  // one that doesn't exist, at its Shell URLs and, through the Bridge, its
  // Own URLs. FGA's silence is a 503, never a 404.
  if ("gated" in app && app.gated && !(await mayView(context, app.slug))) {
    throw data(null, { status: 404 });
  }

  const url = appUrl(app.slug);
  // An External App has no URL on a deployed stage without a domain, so the
  // Shell can't show it there (ADR 0003).
  if (!url) throw data(null, { status: 404 });
  return {
    slug: app.slug,
    label: app.label,
    origin: new URL(url).origin,
    bridged: isBridged(request),
    src: frameSrc(
      url,
      params["*"] ?? "",
      withoutShellParam(new URL(request.url).search),
    ),
    signOutUrl: auth.signOutUrl,
  };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.label ?? "Pock" }];
}

/**
 * Fills the content area with the App; the App scrolls inside its frame.
 * Mirrors the App's location and title as it navigates, and passes them on
 * to the App's Bridge when that's what frames the Shell. Tells the App the
 * Shell's theme (ADR 0007). Carries out the App's Navigation requests to
 * another App's Location, itself or through its Bridge. Asks before it leaves
 * an App that has something to lose. While the Shell replaces the frame, the
 * frame is hidden and, after a moment, the App's loading page shows in its
 * place.
 */
export default function AppFrame({ loaderData }: Route.ComponentProps) {
  const { slug, label, origin, bridged, src, signOutUrl } = loaderData;
  const frame = useRef<HTMLIFrameElement>(null);
  const location = useLocation();
  const arrival = arrivalAt(location, useNavigationType());
  const fragment = useFragment(location.key);
  const navigate = useNavigate();
  const frameLoad = useFrameLoading(frame, origin, label);
  // The App shows the Shell's theme, even where its own cookie is blocked.
  useFrameTheme(frame, origin, useTheme());
  const leaveWarning = useFrameLeaveWarning(frame, origin);

  useFrameLocation(frame, origin, (message) => {
    // Behind React Router's back: telling it would rerun the loader and point
    // the frame at the URL the app is already showing. Keeping the history
    // state keeps React Router's place in the session history. A bridged shell
    // stays marked, so it stays bridged if its frame reloads.
    const search = bridged ? withShellParam(message.search) : message.search;
    window.history.replaceState(
      window.history.state,
      "",
      shellPath(slug, { ...message, search }),
    );
    if (message.title) document.title = message.title;
    if (bridged) window.parent.postMessage(message, origin);
    // Each change of Location is a Page view in the Session's Trail (ADR
    // 0037), keyed to the frame, which each Shell navigation replaces.
    recordPageView(
      { bridged, frame: location.key + fragment, arrival },
      {
        app: slug,
        location: message.path + message.search + message.hash,
        title: message.title,
      },
    );
  });

  useSignInRequired(frame, origin, (message) => {
    // A bridged shell isn't the top window: its bridge signs the app in on
    // the Own URL instead.
    if (bridged) {
      window.parent.postMessage(message, origin);
      return;
    }
    // The whole window signs in as the app's own client (ADR 0004), and comes
    // back to the Shell URL for where the app was going.
    const shellUrl = shellPath(slug, { ...message, hash: "" });
    window.location.assign(
      signInUrl(origin, new URL(shellUrl, window.location.origin).href),
    );
  });

  useSignOutRequired(frame, origin, (message) => {
    // A bridged shell isn't the top window: its bridge finishes the sign-out.
    if (bridged) {
      window.parent.postMessage(message, origin);
      return;
    }
    // The app signed in to a Session that was signed out, but Auth0's is
    // still alive: the whole window finishes the sign-out there (ADR 0005).
    if (signOutUrl) window.location.assign(signOutUrl);
  });

  useNavigateRequest(frame, origin, (message) => {
    // Only to an App the Shell knows, at a path it builds itself on its own
    // origin, so the App can't send the window anywhere else.
    if (!findApp(message.slug)) return;
    // A bridged shell isn't the top window: its bridge leaves for the Shell
    // URL.
    if (bridged) {
      window.parent.postMessage(message, origin);
      return;
    }
    // As a sidebar click does: the target's frame replaces this one. Marked
    // as a link's, for the Page view it leads to.
    void navigate(shellPath(message.slug, message), { state: linked });
  });

  useEffect(() => {
    const url = new URL(window.location.href);
    // A marked URL loaded at the top level: drop the marker it doesn't need.
    if (!bridged && url.searchParams.has(shellParam)) {
      url.search = withoutShellParam(url.search);
      window.history.replaceState(window.history.state, "", url);
    }
  }, [bridged, location.key]);

  return (
    <div
      aria-busy={frameLoad.loading}
      className="relative flex min-h-0 flex-1 flex-col"
    >
      {/* Remounted on each Shell navigation (including a click on the App
          it's already showing, which resets the App) rather than changing its
          src, which would add entries to the shared session history. React
          Router never sees the App's own navigations, so they keep the frame.
          Gone while the Shell navigates, and hidden (but still loading) until
          the new App speaks. Remounted too when the Shell hydrates at a URL
          with a fragment, to load the App at it. */}
      {!frameLoad.navigating && (
        <iframe
          key={location.key + fragment}
          ref={frame}
          title={label}
          src={src + fragment}
          onLoad={frameLoad.onLoad}
          style={frameLoad.loading ? { visibility: "hidden" } : undefined}
          className="w-full flex-1 border-0"
        />
      )}
      {frameLoad.indicator && (
        <LoadingPage
          app={frameLoad.label}
          className="absolute inset-x-0 top-0 animate-in duration-300 fade-in"
        />
      )}
      <LeaveDialog warning={leaveWarning} />
    </div>
  );
}

/** The history state of a Shell navigation an App's link asked for. */
const linked = { via: "link" };

/**
 * How the Shell came to `location`, which it reached by `type`: Back or
 * Forward, an App's link ({@link linked}), or else its own navigation.
 */
function arrivalAt(location: Location, type: NavigationType): Arrival {
  if (type === "POP") return "history";
  const state: unknown = location.state;
  return state &&
    typeof state === "object" &&
    "via" in state &&
    state.via === linked.via
    ? "link"
    : "navigation";
}

function subscribeToNothing() {
  return () => {};
}

/**
 * The fragment to load the App at for the Shell navigation `key`: the Shell
 * URL's as the navigation arrived, which the server never sees, so none
 * until the Shell has hydrated. Kept for the navigation, since the Shell's
 * address follows the App's own fragment from then on.
 *
 * It goes in the frame's first address rather than to a frame already
 * loading: a fragment navigation of a page whose router has started can be
 * undone by the router's next history write, as Next's is.
 */
function useFragment(key: string) {
  const hydrated = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  const [arrived, setArrived] = useState<{ key: string; hash: string }>();
  if (hydrated && arrived?.key !== key) {
    setArrived({ key, hash: window.location.hash });
  }
  return arrived?.key === key ? arrived.hash : "";
}

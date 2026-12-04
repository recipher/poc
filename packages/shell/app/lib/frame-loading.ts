import { findApp } from "@poc/chrome/apps";
import { useFrameReady } from "@poc/frame/receive";
import { type RefObject, useEffect, useRef, useState } from "react";
import {
  type Location,
  matchPath,
  useLocation,
  useNavigation,
} from "react-router";

/** How long a load runs before the indicator shows, so quick ones don't flash. */
const indicatorDelay = 200;

/** How long after the frame's `load` to wait for the App to speak. */
const readyGrace = 1000;

/**
 * The Shell's App frame while it's being replaced: from the moment the Shell
 * starts navigating to an App (covering its own loader), and on the first
 * load, until the new frame's first message that passes the guard (normally
 * its first Location report, sent once it's hydrated). A frame that loads but
 * never speaks (framing refused, ADR 0003, or an error page) is let go
 * {@link readyGrace} after its `load`. Navigations inside the App are its own
 * business and the Shell never sees them start, so they don't count.
 *
 * `navigating` is whether a Shell navigation is under way, when there's no
 * frame to show; `indicator` whether the indicator should show by now, and
 * `label` the App it's for.
 */
export function useFrameLoading(
  frame: RefObject<HTMLIFrameElement | null>,
  origin: string,
  label: string,
) {
  const location = useLocation();
  const navigation = useNavigation();
  const toApp = navigation.location && navigationToApp(navigation.location);
  const navigating = Boolean(toApp);

  // Each Shell navigation remounts the frame under a new location key, so
  // readiness is the frame's under that key. Back or Forward returns to a key
  // seen before, with a new frame, so arriving at a key starts afresh.
  const [ready, setReady] = useState({ key: location.key, ready: false });
  if (ready.key !== location.key) setReady({ key: location.key, ready: false });
  const setReadyKey = (key: string) => setReady({ key, ready: true });
  useFrameReady(frame, origin, () => setReadyKey(location.key));
  const loading = navigating || !ready.ready;

  // The load being shown: the navigation's until it settles, then the frame's.
  const loadKey = toApp ? toApp.key : location.key;
  const [shownKey, setShownKey] = useState<string>();
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setShownKey(loadKey), indicatorDelay);
    return () => clearTimeout(timer);
  }, [loading, loadKey]);

  const grace = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(grace.current), [location.key]);
  function startGrace(key: string) {
    clearTimeout(grace.current);
    grace.current = setTimeout(() => setReadyKey(key), readyGrace);
  }

  // A frame the server rendered can load before the Shell hydrates, and
  // React never hears its `load`. One that has left its blank first document
  // for its App's page (on another origin, so unreadable) has at least begun
  // loading: count from now.
  useEffect(() => {
    if (loadedBeforeMount(frame.current)) startGrace(location.key);
  }, [frame, location.key]);

  return {
    loading,
    navigating,
    indicator: loading && shownKey === loadKey,
    label: toApp ? toApp.label : label,
    onLoad: () => startGrace(location.key),
  };
}

/**
 * A Shell navigation to `going`, if it's to an App: its key, and the App's
 * label.
 */
function navigationToApp(going: Location) {
  const app = findApp(matchPath("/:app/*", going.pathname)?.params.app);
  return app && { key: going.key, label: app.label };
}

/** Whether `frame` already shows a page other than its blank first one. */
function loadedBeforeMount(frame: HTMLIFrameElement | null) {
  const window = frame?.contentWindow;
  if (!window) return false;
  try {
    return window.location.href !== "about:blank";
  } catch {
    return true;
  }
}

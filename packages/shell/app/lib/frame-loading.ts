import { findApp } from "@poc/chrome/apps";
import { useFrameReady } from "@poc/frame/receive";
import { type RefObject, useEffect, useRef, useState } from "react";
import {
  type Location,
  matchPath,
  useLocation,
  useNavigation,
} from "react-router";

/** Delay in ms before the loading indicator shows, so quick loads don't flash. */
const indicatorDelay = 200;

/** Grace period in ms after `load` to wait for the App to speak. */
const readyGrace = 1000;

/**
 * Tracks a Shell-level App load until the frame's first guarded message
 * (normally its first Location report after hydration). A frame that loads
 * without speaking (framing refused, ADR 0003, or an error page) is released
 * after {@link readyGrace}. In-App navigations don't trigger this.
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

function navigationToApp(going: Location) {
  const app = findApp(matchPath("/:app/*", going.pathname)?.params.app);
  return app && { key: going.key, label: app.label };
}

function loadedBeforeMount(frame: HTMLIFrameElement | null) {
  const window = frame?.contentWindow;
  if (!window) return false;
  try {
    return window.location.href !== "about:blank";
  } catch {
    return true;
  }
}

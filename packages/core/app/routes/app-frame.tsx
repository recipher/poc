import { useFrameLocation } from "@poc/frame/receive";
import { useRef } from "react";
import { data, useLocation } from "react-router";

import { findApp, frameSrc, shellPath } from "../lib/apps";
import { appUrl } from "../lib/apps.server";

import type { Route } from "./+types/app-frame";

export function loader({ params, request }: Route.LoaderArgs) {
  const app = findApp(params.app);
  if (!app) throw data(null, { status: 404 });

  const url = appUrl(app.slug);
  return {
    slug: app.slug,
    label: app.label,
    origin: new URL(url).origin,
    src: frameSrc(url, params["*"] ?? "", new URL(request.url).search),
  };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.label ?? "POC" }];
}

/**
 * Fills the content area with the app; the app scrolls inside its frame.
 * Mirrors the app's location and title as it navigates.
 */
export default function AppFrame({ loaderData }: Route.ComponentProps) {
  const { slug, label, origin, src } = loaderData;
  const frame = useRef<HTMLIFrameElement>(null);
  const location = useLocation();

  useFrameLocation(frame, origin, (message) => {
    // Behind React Router's back: telling it would rerun the loader and point
    // the frame at the URL the app is already showing. Keeping the history
    // state keeps React Router's place in the session history.
    window.history.replaceState(
      window.history.state,
      "",
      shellPath(slug, message),
    );
    if (message.title) document.title = message.title;
  });

  return (
    // Remounted on each Core navigation (including a click on the app it's
    // already showing, which resets the app) rather than changing its src,
    // which would add entries to the shared session history. React Router
    // never sees the app's own navigations, so they keep the frame.
    <iframe
      key={location.key}
      ref={frame}
      title={label}
      src={src}
      className="w-full flex-1 border-0"
    />
  );
}

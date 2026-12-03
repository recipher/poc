import { data } from "react-router";

import { findApp, frameSrc } from "../lib/apps";
import { appUrl } from "../lib/apps.server";

import type { Route } from "./+types/app-frame";

export function loader({ params, request }: Route.LoaderArgs) {
  const app = findApp(params.app);
  if (!app) throw data(null, { status: 404 });

  return {
    slug: app.slug,
    label: app.label,
    src: frameSrc(
      appUrl(app.slug),
      params["*"] ?? "",
      new URL(request.url).search,
    ),
  };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.label ?? "POC" }];
}

/** Fills the content area with the app; the app scrolls inside its frame. */
export default function AppFrame({ loaderData }: Route.ComponentProps) {
  const { slug, label, src } = loaderData;
  return (
    // Keyed by app so switching apps remounts the frame instead of changing
    // its src, which would add entries to the shared session history.
    <iframe
      key={slug}
      title={label}
      src={src}
      className="w-full flex-1 border-0"
    />
  );
}

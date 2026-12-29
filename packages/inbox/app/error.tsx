"use client";

import { appLabel } from "@poc/chrome/apps";
import { StatusPage } from "@poc/chrome/components/status-page";

import { slug } from "./app";

export default function ErrorPage({ error }: { error: Error }) {
  return (
    <StatusPage
      error={error}
      app={appLabel(slug)}
      dev={process.env.NODE_ENV === "development"}
    />
  );
}

"use client";

import { StatusPage } from "@poc/chrome/components/status-page";

import { label } from "./app";

/**
 * An error thrown below the root layout, as a status page inside the layout,
 * framed or in Isolation, so with no top bar. "Try again" reloads the page.
 */
export default function ErrorPage({ error }: { error: Error }) {
  return (
    <StatusPage
      error={error}
      app={label}
      home="/"
      dev={process.env.NODE_ENV === "development"}
    />
  );
}

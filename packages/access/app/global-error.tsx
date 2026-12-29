"use client";

import { appLabel } from "@poc/chrome/apps";
import { StatusPage } from "@poc/chrome/components/status-page";
import { ThemeScript } from "@poc/chrome/components/theme-script";

import "@poc/ui/globals.css";
import { slug } from "./app";

export default function GlobalError({ error }: { error: Error }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <ThemeScript />
      </head>
      <body>
        <StatusPage
          error={error}
          app={appLabel(slug)}
          topBar
          dev={process.env.NODE_ENV === "development"}
        />
      </body>
    </html>
  );
}

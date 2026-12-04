"use client";

import type { AppSlug } from "@poc/chrome/apps";
import {
  ChromeInIsolation,
  type Isolation,
} from "@poc/chrome/components/isolated-layout";

/**
 * The page, inside the navigation and header the Shell would draw when Admin
 * runs in Isolation (ADR 0006), and on its own in Shell mode. A client
 * component, since the layout's sidebar and menus are, for the root layout
 * to render with what it read from the request.
 */
export function IsolatedChrome({
  slug,
  isolation,
  children,
}: {
  slug: AppSlug;
  isolation: Isolation | undefined;
  children: React.ReactNode;
}) {
  return (
    <ChromeInIsolation slug={slug} isolation={isolation}>
      {children}
    </ChromeInIsolation>
  );
}

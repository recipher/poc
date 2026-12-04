"use client";

import { chooseTheme } from "@poc/chrome/theme";
import { useShellReport, useShellTheme } from "@poc/frame/next";

/**
 * What Access tells the Shell and takes from it, on every page: a Location
 * report after each navigation, and the Shell's theme (ADR 0007). The root
 * layout renders it, a server component, so it passes the Shell's origin in.
 */
export function ShellLink({ shellOrigin }: { shellOrigin?: string }) {
  useShellReport(shellOrigin);
  useShellTheme(shellOrigin, chooseTheme);
  return null;
}

"use client";

import { chooseTheme } from "@poc/chrome/theme";
import { useShellReport, useShellTheme } from "@poc/frame/next";

/**
 * What the Inbox tells the Shell and takes from it, on every page: a
 * Location report after each navigation (which also hears whether the Shell
 * carries out Navigation requests, for the rows' `ShellLink`s), and the
 * Shell's theme (ADR 0007). The root layout renders it, a server component,
 * so it passes the Shell's origin in.
 */
export function ShellContract({ shellOrigin }: { shellOrigin?: string }) {
  useShellReport(shellOrigin);
  useShellTheme(shellOrigin, chooseTheme);
  return null;
}

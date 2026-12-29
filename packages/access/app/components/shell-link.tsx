"use client";

import { chooseTheme } from "@poc/chrome/theme";
import { useShellReport, useShellTheme } from "@poc/frame/next";

export function ShellLink({ shellOrigin }: { shellOrigin?: string }) {
  useShellReport(shellOrigin);
  useShellTheme(shellOrigin, chooseTheme);
  return null;
}

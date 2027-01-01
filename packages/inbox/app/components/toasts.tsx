"use client";

import { useTheme } from "@poc/chrome/theme";
import { Toaster } from "@poc/ui/components/sonner";

/**
 * Where the Inbox's toasts show: in its own frame, never the Shell's, so they
 * show in Isolation too. They follow the theme `<html>` shows, which framed
 * is the one the Shell sends (ADR 0007).
 */
export function Toasts() {
  const { shown } = useTheme();
  return <Toaster theme={shown} />;
}

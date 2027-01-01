import { useEffect } from "react";
import {
  Toaster,
  toastError,
  toastNotice,
  toastSuccess,
} from "@poc/ui/components/sonner";
import type { Theme } from "../src/examples.ts";

function Toasts({ theme, show }: { theme: Theme; show: () => void }) {
  useEffect(show, [show]);
  return <Toaster theme={theme} />;
}

function success() {
  toastSuccess("Kenji Tanaka saved");
}

export function Success({ theme }: { theme: Theme }) {
  return <Toasts theme={theme} show={success} />;
}

function error() {
  toastError("Couldn’t save Kenji Tanaka. Try again.");
}

/** Called `Failure`, as `Error` is JavaScript’s own. */
export function Failure({ theme }: { theme: Theme }) {
  return <Toasts theme={theme} show={error} />;
}

function notice() {
  toastNotice("Aisha Khan assigned you the March Pay run");
}

export function Notice({ theme }: { theme: Theme }) {
  return <Toasts theme={theme} show={notice} />;
}

function several() {
  notice();
  toastNotice("Tom Reed approved your Timesheet");
  toastNotice("Priya Shah archived Brightside Ltd");
}

export function Several({ theme }: { theme: Theme }) {
  return <Toasts theme={theme} show={several} />;
}

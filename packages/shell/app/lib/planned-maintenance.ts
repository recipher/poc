// The Shell's browser side of Planned Maintenance (ADR 0054): the root
// loader doesn't run again while a User stays in one App, so the Shell asks
// its own server what's planned every few minutes and when its tab is shown
// again, and the banners and the navigation's marks follow the answer.
import {
  parseMaintenanceSwitch,
  plannedOf,
} from "@poc/auth/maintenance-switch";
import type { Planned } from "@poc/chrome/planned-maintenance";
import { useEffect, useState } from "react";

/** Where the Shell asks what's planned: its own server. */
export const plannedMaintenancePath = "/planned-maintenance";

/** How often the Shell asks, in milliseconds. */
const interval = 5 * 60 * 1000;

/**
 * What's planned, starting from `initial` (the root loader's, and again
 * whenever the loader runs again), then as the Shell's server answers when
 * asked every 5 minutes and when the tab is shown again, no more often. A
 * failed ask (a 401, a 503, the network) keeps what there is.
 */
export function usePlannedMaintenance(initial: Planned | undefined) {
  const [state, setState] = useState({ initial, planned: initial });
  // The loader ran again: its answer is the newest.
  if (state.initial !== initial) setState({ initial, planned: initial });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    // Each ask's number: only the newest one's answer is taken.
    let latest = 0;

    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(() => void ask(), interval);
    }

    async function ask() {
      const asking = ++latest;
      schedule();
      const planned = await fetchPlanned();
      if (stopped || asking !== latest || planned === undefined) return;
      setState((current) => ({ ...current, planned }));
    }

    function onChange() {
      if (document.visibilityState === "visible") void ask();
    }

    schedule();
    document.addEventListener("visibilitychange", onChange);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onChange);
    };
  }, []);

  return state.planned;
}

/**
 * What the Shell's server says is planned, read as the switch's reader reads
 * the switch, since its answer has the switch's shape; or `undefined` if it
 * fails.
 */
async function fetchPlanned(): Promise<Planned | undefined> {
  try {
    const response = await fetch(plannedMaintenancePath, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return undefined;
    return plannedOf(parseMaintenanceSwitch(await response.text()));
  } catch {
    return undefined;
  }
}

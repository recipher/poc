// The Shell's browser side of Planned Maintenance (ADR 0054): the root
// loader doesn't run again while a User stays in one App, so the Shell asks
// its own server what's planned every few minutes and when its tab is shown
// again, and the banners and the navigation's marks follow the answer.
import type { Announcement } from "@poc/chrome/components/planned-maintenance-banner";
import { useEffect, useState } from "react";

/** Where the Shell asks what's planned: its own server. */
export const plannedMaintenancePath = "/planned-maintenance";

/** How often the Shell asks, in milliseconds. */
const interval = 5 * 60 * 1000;

/** What's planned: the suite's announcement and each App's. */
export interface Planned {
  suite?: Announcement;
  apps?: Partial<Record<string, Announcement>>;
}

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

/** What the Shell's server says is planned, or `undefined` if it fails. */
async function fetchPlanned(): Promise<Planned | undefined> {
  try {
    const response = await fetch(plannedMaintenancePath, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return undefined;
    const body: unknown = await response.json();
    return plannedIn(body);
  } catch {
    return undefined;
  }
}

/** The `planned` of a well-formed answer, or `undefined`. */
function plannedIn(body: unknown): Planned | undefined {
  if (!isRecord(body) || !isRecord(body.planned)) return undefined;
  const { suite, apps } = body.planned;
  if (suite !== undefined && !isAnnouncement(suite)) return undefined;
  if (apps !== undefined && !isRecord(apps)) return undefined;
  return {
    suite,
    apps: Object.fromEntries(
      Object.entries(apps ?? {}).filter(([, entry]) => isAnnouncement(entry)),
    ) as Record<string, Announcement>,
  };
}

function isAnnouncement(value: unknown): value is Announcement {
  return isRecord(value) && typeof value.at === "string";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The Shell's browser side of recording Page views (ADR 0037): one Page view
// per change of Location an App reports, held in memory and sent to the
// Shell's own server in batches. Recording is best-effort: what isn't sent is
// lost, and nothing here may slow down or break the page.
import type { PageViewVia } from "@poc/events";

export const pageViewsPath = "/page-views";

export interface Report {
  app: string;
  location: string;
  title: string;
}

interface PageView extends Report {
  id: string;
  revision: number;
  via: PageViewVia;
  tab: string;
  time: string;
}

export type Arrival = Extract<PageViewVia, "navigation" | "link" | "history">;

export interface PageViewRecorder {
  report(frame: string, report: Report, arrival?: Arrival): void;
  leave(report: Report): void;
  flush(): void;
  stop(): void;
}

/** Max batch wait in ms. */
const sendEvery = 5_000;

const sendAt = 20;

const tabKey = "poc.tab";

function tabId(): string {
  try {
    let tab = sessionStorage.getItem(tabKey);
    if (!tab) {
      tab = crypto.randomUUID();
      sessionStorage.setItem(tabKey, tab);
    }
    return tab;
  } catch {
    // Storage refused: a tab id for this document alone.
    return crypto.randomUUID();
  }
}

/**
 * Sends a batch to the Shell's server by `sendBeacon`, which outlives the
 * page, or, if that refuses it (over the browser's quota, say), by `fetch`
 * with `keepalive`. Sent as text, so no preflight; the server parses it all
 * the same. Never retried, and nothing that goes wrong escapes.
 */
function send(body: string) {
  try {
    if (navigator.sendBeacon(pageViewsPath, body)) return;
  } catch {
    // Fall back as for a refusal.
  }
  try {
    fetch(pageViewsPath, { method: "POST", body, keepalive: true }).catch(
      () => {},
    );
  } catch {
    // Lost, as recording allows.
  }
}

export function createPageViewRecorder({
  bridged,
}: {
  bridged: boolean;
}): PageViewRecorder {
  const tab = tabId();
  let frame: string | undefined;
  let current: PageView | undefined;
  let first = true;
  const waiting = new Map<string, PageView>();

  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    if (waiting.size === 0) return;
    const body = JSON.stringify([...waiting.values()]);
    waiting.clear();
    send(body);
  };
  const flushWhenHidden = () => {
    if (document.visibilityState === "hidden") flush();
  };
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", flushWhenHidden);

  const wait = (view: PageView) => {
    waiting.set(view.id, view);
    if (waiting.size >= sendAt) flush();
    else timer ??= setTimeout(flush, sendEvery);
  };

  return {
    report(reportingFrame, report, arrival = "navigation") {
      if (reportingFrame === frame && current) {
        if (report.location === current.location) {
          if (report.title === current.title) return;
          current = {
            ...current,
            title: report.title,
            revision: current.revision + 1,
          };
          wait(current);
          return;
        }
      }
      const via: PageViewVia = first
        ? bridged
          ? "bridge"
          : "open"
        : reportingFrame === frame
          ? "app"
          : arrival;
      first = false;
      frame = reportingFrame;
      current = {
        ...report,
        id: crypto.randomUUID(),
        revision: 1,
        via,
        tab,
        time: new Date().toISOString(),
      };
      wait(current);
    },
    leave(report) {
      wait({
        ...report,
        id: crypto.randomUUID(),
        revision: 1,
        via: "navigation",
        tab,
        time: new Date().toISOString(),
      });
      flush();
    },
    flush,
    stop() {
      clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flushWhenHidden);
    },
  };
}

let documentRecorder: PageViewRecorder | undefined;

export function recordPageView(
  {
    bridged,
    frame,
    arrival,
  }: { bridged: boolean; frame: string; arrival: Arrival },
  report: Report,
): void {
  // Recording never breaks the page: a Page view that fails is lost.
  try {
    documentRecorder ??= createPageViewRecorder({ bridged });
    documentRecorder.report(frame, report, arrival);
  } catch (error) {
    console.warn("Couldn't record a Page view", error);
  }
}

export function recordLeaving(
  { bridged }: { bridged: boolean },
  report: Report,
): void {
  try {
    documentRecorder ??= createPageViewRecorder({ bridged });
    documentRecorder.leave(report);
  } catch (error) {
    console.warn("Couldn't record leaving the Shell", error);
  }
}

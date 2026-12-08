// The Shell's browser side of recording Page views (ADR 0037): one Page view
// per change of Location an App reports, held in memory and sent to the
// Shell's own server in batches. Recording is best-effort: what isn't sent is
// lost, and nothing here may slow down or break the page.
import type { PageViewVia } from "@poc/events";

/** Where the browser side sends its Page views: the Shell's own server. */
export const pageViewsPath = "/page-views";

/** A Location report, as the Shell records it. */
export interface Report {
  /** The App's slug. */
  app: string;
  /** The App's path, search and hash. */
  location: string;
  title: string;
}

/** A Page view as the browser side sends it. */
interface PageView extends Report {
  id: string;
  revision: number;
  via: PageViewVia;
  tab: string;
  time: string;
}

/**
 * How the Shell came to load a frame, after the document's first: a click in
 * its own navigation, an App's Navigation request, or Back or Forward.
 */
export type Arrival = Extract<PageViewVia, "navigation" | "link" | "history">;

export interface PageViewRecorder {
  /**
   * Records a Location report from the frame `frame`, a key the Shell gives
   * each frame it loads, which it loaded by `arrival`. A report at the
   * Location already showing is dropped, or, if only its title changed,
   * resent as a new revision.
   */
  report(frame: string, report: Report, arrival?: Arrival): void;
  /**
   * Records leaving the Shell for an Unmigrated Application from its
   * navigation, `report` giving its slug as the App and its address as the
   * Location, and sends it at once with the rest waiting, since the page
   * is going. The frame's Page views carry on as before, should it stay.
   */
  leave(report: Report): void;
  /** Sends the Page views waiting, if any. */
  flush(): void;
  /** Stops listening for the page being hidden away. */
  stop(): void;
}

/** How long a Page view waits, at most, before it's sent. */
const sendEvery = 5_000;

/** How many Page views may wait before they're sent at once. */
const sendAt = 20;

const tabKey = "poc.tab";

/**
 * The browser tab's id: random, and kept in the tab's session storage, so a
 * reload keeps it and another tab has its own.
 */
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

/**
 * The recorder for one Shell document. The first Page view is `open`, or
 * `bridge` in a Bridged Shell; a new frame's first is how the Shell loaded
 * it (its `Arrival`), and the rest in the same frame `app`. Page views wait
 * in memory, and go in a batch 5 s after the first waits, whenever 20 are
 * waiting, and when the page is hidden or left.
 */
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

/**
 * Records a Location report from the frame `frame` with the Shell
 * document's one recorder, made on its first report, so it outlives each
 * frame and page in the Shell.
 */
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

/**
 * Records leaving the Shell for an Unmigrated Application, chosen in the
 * Shell's navigation, with the Shell document's one recorder, and sends it
 * at once: `report` is its slug, address and label.
 */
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

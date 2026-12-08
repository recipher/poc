// The Shell's browser side of recording Page views (ADR 0037): one Page view
// per change of Location an App reports, held in memory and sent to the
// Shell's own server when the page is hidden away. Recording is best-effort:
// what isn't sent is lost.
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

export interface PageViewRecorder {
  /**
   * Records a Location report from the frame `frame`, a key the Shell gives
   * each frame it loads. A report at the Location already showing is
   * dropped, or, if only its title changed, resent as a new revision.
   */
  report(frame: string, report: Report): void;
  /** Sends the Page views waiting, if any. */
  flush(): void;
  /** Stops listening for the page being hidden away. */
  stop(): void;
}

const tabKey = "poc.tab";

/**
 * The browser tab's id: random, and kept in the tab's session storage, so a
 * reload keeps it and another tab has its own.
 */
function tabId(): string {
  let tab = sessionStorage.getItem(tabKey);
  if (!tab) {
    tab = crypto.randomUUID();
    sessionStorage.setItem(tabKey, tab);
  }
  return tab;
}

/**
 * The recorder for one Shell document. The first Page view is `open`, or
 * `bridge` in a Bridged Shell; a new frame's first is `navigation`, and the
 * rest in the same frame `app`.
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

  const flush = () => {
    if (waiting.size === 0) return;
    const body = JSON.stringify([...waiting.values()]);
    waiting.clear();
    // Sent as text, so no preflight; the server parses it all the same.
    navigator.sendBeacon(pageViewsPath, body);
  };
  window.addEventListener("pagehide", flush);

  return {
    report(reportingFrame, report) {
      if (reportingFrame === frame && current) {
        if (report.location === current.location) {
          if (report.title === current.title) return;
          current = {
            ...current,
            title: report.title,
            revision: current.revision + 1,
          };
          waiting.set(current.id, current);
          return;
        }
      }
      const via: PageViewVia = first
        ? bridged
          ? "bridge"
          : "open"
        : reportingFrame === frame
          ? "app"
          : "navigation";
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
      waiting.set(current.id, current);
    },
    flush,
    stop() {
      window.removeEventListener("pagehide", flush);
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
  { bridged, frame }: { bridged: boolean; frame: string },
  report: Report,
): void {
  documentRecorder ??= createPageViewRecorder({ bridged });
  documentRecorder.report(frame, report);
}

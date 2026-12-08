import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createPageViewRecorder, pageViewsPath } from "./page-views";

let sent: { url: string; body: unknown[] }[];

beforeEach(() => {
  sent = [];
  sessionStorage.clear();
  Object.defineProperty(navigator, "sendBeacon", {
    configurable: true,
    value: vi.fn((url: string, body: string) => {
      sent.push({ url, body: JSON.parse(body) as unknown[] });
      return true;
    }),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const workers = { app: "worker", location: "/workers", title: "Workers" };
const mia = { app: "worker", location: "/workers/1", title: "Mia" };

describe("the Shell's Page view recorder", () => {
  it("records the first report of the document as open, later ones in the frame as app, and a new frame's as navigation", () => {
    const recorder = createPageViewRecorder({ bridged: false });

    recorder.report("frame-1", workers);
    recorder.report("frame-1", mia);
    recorder.report("frame-2", { ...workers, app: "account" });
    recorder.flush();

    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe(pageViewsPath);
    expect(sent[0].body).toMatchObject([
      { ...workers, via: "open", revision: 1 },
      { ...mia, via: "app", revision: 1 },
      { ...workers, app: "account", via: "navigation", revision: 1 },
    ]);
  });

  it("records a new frame's first as how the Shell got there: link for an App's Navigation request, history for Back or Forward", () => {
    const recorder = createPageViewRecorder({ bridged: false });

    recorder.report("frame-1", workers);
    recorder.report("frame-2", mia, "link");
    recorder.report("frame-3", workers, "history");
    recorder.report("frame-4", mia, "navigation");
    recorder.flush();

    expect(sent[0].body).toMatchObject([
      { via: "open" },
      { via: "link" },
      { via: "history" },
      { via: "navigation" },
    ]);
  });

  it("records a new frame load even at the Location already showing, and a reload's first report", () => {
    const recorder = createPageViewRecorder({ bridged: false });
    recorder.report("frame-1", workers);
    recorder.report("frame-1", workers);
    recorder.report("frame-2", workers);
    recorder.flush();
    // A reload, or a return from sign-in: a new Shell document.
    const reloaded = createPageViewRecorder({ bridged: false });
    reloaded.report("frame-1", workers);
    reloaded.flush();

    expect(sent.map(({ body }) => body)).toMatchObject([
      [{ via: "open" }, { via: "navigation" }],
      [{ via: "open" }],
    ]);
  });

  it("records a change of only the query or the hash", () => {
    const recorder = createPageViewRecorder({ bridged: false });

    recorder.report("frame-1", workers);
    recorder.report("frame-1", { ...workers, location: "/workers?q=mia" });
    recorder.report("frame-1", { ...workers, location: "/workers?q=mia#top" });
    recorder.flush();

    expect(sent[0].body).toMatchObject([
      { location: "/workers", via: "open" },
      { location: "/workers?q=mia", via: "app" },
      { location: "/workers?q=mia#top", via: "app" },
    ]);
  });

  it("records a Bridged Shell's first as bridge", () => {
    const recorder = createPageViewRecorder({ bridged: true });

    recorder.report("frame-1", workers);
    recorder.flush();

    expect(sent[0].body).toMatchObject([{ via: "bridge" }]);
  });

  it("drops a re-report of the same Location, and resends a title change as a new revision of the same Page view", () => {
    const recorder = createPageViewRecorder({ bridged: false });

    recorder.report("frame-1", { ...mia, title: "Loading…" });
    recorder.flush();
    recorder.report("frame-1", { ...mia, title: "Loading…" });
    recorder.report("frame-1", mia);
    recorder.flush();

    const [[first], [second]] = sent.map(({ body }) => body) as {
      id: string;
      revision: number;
      title: string;
    }[][];
    expect(second).toMatchObject({ id: first.id, revision: 2, title: "Mia" });
    expect(sent[1].body).toHaveLength(1);
  });

  it("stamps each with a random id, the tab's id, kept for the tab, and the time", () => {
    const first = createPageViewRecorder({ bridged: false });
    first.report("frame-1", workers);
    first.report("frame-1", mia);
    first.flush();
    // A reload: the same tab.
    const second = createPageViewRecorder({ bridged: false });
    second.report("frame-1", workers);
    second.flush();

    const views = sent.flatMap(({ body }) => body) as {
      id: string;
      tab: string;
      time: string;
    }[];
    expect(new Set(views.map(({ id }) => id)).size).toBe(3);
    expect(new Set(views.map(({ tab }) => tab)).size).toBe(1);
    expect(views[0].tab).toMatch(/^[0-9a-f-]{36}$/);
    expect(Number.isNaN(Date.parse(views[0].time))).toBe(false);
  });

  it("sends what's waiting when the page is hidden away, and nothing when nothing is", () => {
    const recorder = createPageViewRecorder({ bridged: false });
    recorder.report("frame-1", workers);

    window.dispatchEvent(new Event("pagehide"));
    window.dispatchEvent(new Event("pagehide"));

    expect(sent).toHaveLength(1);
    recorder.stop();
  });
});

describe("the recorder's batches", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("sends what's waiting 5 s after the first Page view waits", () => {
    const recorder = createPageViewRecorder({ bridged: false });
    recorder.report("frame-1", workers);
    vi.advanceTimersByTime(4_000);
    recorder.report("frame-1", mia);

    vi.advanceTimersByTime(999);
    expect(sent).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toHaveLength(2);

    vi.advanceTimersByTime(10_000);
    expect(sent).toHaveLength(1);
    recorder.stop();
  });

  it("sends at once whenever 20 are waiting", () => {
    const recorder = createPageViewRecorder({ bridged: false });
    for (let page = 1; page <= 19; page++) {
      recorder.report("frame-1", { ...workers, location: `/workers/${page}` });
    }
    expect(sent).toHaveLength(0);

    recorder.report("frame-1", { ...workers, location: "/workers/20" });

    expect(sent).toHaveLength(1);
    expect(sent[0].body).toHaveLength(20);
    recorder.report("frame-1", mia);
    expect(sent).toHaveLength(1);
    recorder.stop();
  });

  it("sends what's waiting when the tab is hidden, but not when it shows again", () => {
    const recorder = createPageViewRecorder({ bridged: false });
    recorder.report("frame-1", workers);

    showing("visible");
    expect(sent).toHaveLength(0);
    showing("hidden");
    expect(sent).toHaveLength(1);

    recorder.stop();
    recorder.report("frame-1", mia);
    showing("hidden");
    expect(sent).toHaveLength(1);
  });
});

describe("a batch sendBeacon refuses", () => {
  it("goes by fetch with keepalive instead, once, and a failed fetch is let go", async () => {
    vi.mocked(navigator.sendBeacon).mockReturnValue(false);
    const fetched = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new TypeError("Failed to fetch"));
    const recorder = createPageViewRecorder({ bridged: false });
    recorder.report("frame-1", workers);

    recorder.flush();
    await Promise.resolve();

    expect(fetched).toHaveBeenCalledOnce();
    const [url, init] = fetched.mock.calls[0];
    expect(url).toBe(pageViewsPath);
    expect(init).toMatchObject({ method: "POST", keepalive: true });
    expect(JSON.parse(init?.body as string)).toMatchObject([workers]);
    recorder.flush();
    expect(fetched).toHaveBeenCalledOnce();
    recorder.stop();
  });
});

/** The tab's visibility changing to `state`. */
function showing(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: state,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

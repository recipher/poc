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

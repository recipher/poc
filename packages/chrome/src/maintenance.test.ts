import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apps } from "./apps";
import { maintenancePage } from "./maintenance";

/** Shows the page's document as the browser would, with no User about. */
function show(html: string) {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
}

const page = document;

/** Runs the page's scripts, as the browser would on loading it. */
function runScripts(html: string) {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  for (const script of parsed.querySelectorAll("script")) {
    new Function(script.textContent)();
  }
}

/** Puts this process, and so the dates the page shows, in time zone `zone`. */
function inZone(zone: string) {
  process.env.TZ = zone;
}

const zone = process.env.TZ;
afterEach(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

const worker = {
  slug: "worker",
  since: "2026-12-10T09:00:00Z",
  until: "2026-12-10T11:30:00Z",
  message: "Moving Worker to a new database.",
};

describe("the maintenance page", () => {
  it("names the App under Maintenance, with nothing else to say", () => {
    show(maintenancePage({ slug: "worker", since: worker.since }));

    expect(page.title).toBe("Worker is under maintenance");
    const heading = screen.getByRole("heading", {
      level: 1,
      name: "Worker is under maintenance",
    });
    expect(heading).toHaveTextContent("Worker");
    expect(heading).toHaveTextContent("Under maintenance");
    const updates = screen.getByRole("list", { name: "Updates" });
    expect(updates).toHaveTextContent(
      "It’s closed while work is carried out on it.",
    );
    expect(within(updates).getByText(/09:00 UTC/)).toHaveAttribute(
      "datetime",
      "2026-12-10T09:00:00.000Z",
    );
    expect(page.body).toHaveTextContent(
      "Started 09:00 UTC on 10 December 2026",
    );
    expect(page.body).toHaveTextContent("No end time given");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText(/Expected back/)).not.toBeInTheDocument();
  });

  it("names the whole suite without an App, listing every App as under maintenance", () => {
    show(maintenancePage({ since: worker.since }));

    expect(page.title).toBe("Pock is under maintenance");
    expect(
      screen.getByRole("heading", { name: "Pock is under maintenance" }),
    ).toBeInTheDocument();
    const list = within(screen.getByRole("list", { name: "Apps" }));
    expect(list.getAllByRole("listitem")).toHaveLength(apps.length);
    for (const { label } of apps) {
      expect(list.getByText(label).closest("li")).toHaveTextContent(
        `${label}Under maintenance`,
      );
    }
    expect(list.getByText("Legal Entities")).toBeInTheDocument();
  });

  it("lists no Apps for one App", () => {
    show(maintenancePage(worker));

    expect(
      screen.queryByRole("list", { name: "Apps" }),
    ).not.toBeInTheDocument();
  });

  it("shows the message as the update, and when it's expected back, when given", () => {
    show(maintenancePage(worker));

    expect(screen.getByRole("list", { name: "Updates" })).toHaveTextContent(
      "Moving Worker to a new database.",
    );
    const until = screen.getByText("11:30 UTC on 10 December 2026");
    expect(until).toHaveAttribute("datetime", "2026-12-10T11:30:00.000Z");
    expect(until.parentElement).toHaveTextContent(
      "Expected back 11:30 UTC on 10 December 2026",
    );
    expect(page.body).not.toHaveTextContent("No end time given");
  });

  it("says when POC_MAINTENANCE on this server shut it, and how to reopen", () => {
    show(maintenancePage({ since: worker.since, local: true }));

    expect(page.body).toHaveTextContent(
      "POC_MAINTENANCE on this server shut it, so npm run maintenance can’t reopen it: restart the server without POC_MAINTENANCE.",
    );
  });

  it("says nothing of POC_MAINTENANCE when the switch shut it", () => {
    show(maintenancePage({ since: worker.since }));

    expect(page.body).not.toHaveTextContent("POC_MAINTENANCE");
  });

  it("shows the message as text, never as markup", () => {
    show(
      maintenancePage({
        since: worker.since,
        message: "<script>alert(1)</script> & more",
      }),
    );

    expect(
      screen.getByText("<script>alert(1)</script> & more"),
    ).toBeInTheDocument();
    expect(page.body).not.toContainHTML("<script>alert(1)</script>");
  });

  it("shows its times in the browser's time zone, naming it", () => {
    inZone("Asia/Tokyo");
    const html = maintenancePage({
      since: "2098-12-31T22:00:00Z",
      until: "2099-01-01T00:30:00Z",
    });
    show(html);

    runScripts(html);

    const until = page.querySelector('time[datetime^="2099"]');
    expect(until).toHaveTextContent(/9:30/);
    expect(until).toHaveTextContent(/2099/);
    expect(until).toHaveTextContent(/GMT\+9/);
    expect(page.body).not.toHaveTextContent(/UTC/);
  });

  it("leaves out an until that isn't a time", () => {
    show(maintenancePage({ since: worker.since, until: "soon" }));

    expect(screen.queryByText(/Expected back/)).not.toBeInTheDocument();
    expect(page.body).toHaveTextContent("No end time given");
  });
});

/** The custom properties `selector`'s block in `css` sets, by name. */
function properties(css: string, selector: string) {
  const start = css.indexOf(`${selector} {`) + selector.length + 2;
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [
      name,
      value.trim(),
    ]),
  );
}

describe("the maintenance page's theme", () => {
  const globals = readFileSync(
    resolve(import.meta.dirname, "../../ui/src/styles/globals.css"),
    "utf8",
  );

  afterEach(() => {
    document.cookie = "theme=; Max-Age=0";
    document.documentElement.className = "";
  });

  it("has @poc/ui's light and dark tokens, with no stylesheet to load", () => {
    show(maintenancePage(worker));
    const css = page
      .querySelector("style")!
      .textContent.replaceAll(/\s+/g, " ");

    expect(page.querySelector('link[rel="stylesheet"]')).toBeNull();
    const light = properties(globals, ":root");
    const dark = properties(globals, ".dark");
    for (const name of ["background", "foreground", "muted", "border"]) {
      expect(css).toContain(`--${name}:${light[name]}`);
      expect(css).toMatch(
        new RegExp(
          `:root\\.dark\\{[^}]*--${name}:${escapeRegExp(dark[name]!)}`,
        ),
      );
    }
  });

  it("shows the theme chosen in the suite, else the system's", () => {
    const html = maintenancePage(worker);
    show(html);

    runScripts(html);
    expect(document.documentElement).not.toHaveClass("dark");

    document.cookie = "theme=dark";
    runScripts(html);
    expect(document.documentElement).toHaveClass("dark");
  });
});

function escapeRegExp(text: string) {
  return text.replaceAll(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

describe("the maintenance page, framed or not", () => {
  const rest =
    "The rest of Pock is still open — pick another App from the menu.";

  /** Shows `html` as loaded at the top level, or framed by the Shell. */
  function load(html: string, framed: boolean) {
    if (framed) vi.stubGlobal("parent", {});
    show(html);
    runScripts(html);
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.className = "";
  });

  it("has its own header and sits centred at the top level, as at an Own URL", () => {
    load(maintenancePage(worker), false);

    expect(screen.getByRole("banner")).toBeVisible();
    expect(screen.getByRole("banner")).toHaveTextContent("Pock / Status");
    expect(document.documentElement).not.toHaveClass("framed");
    expect(screen.getByText(rest)).not.toBeVisible();
  });

  it("drops its header in the Shell's frame, sits at the left, and points to the rest of Pock", () => {
    load(maintenancePage(worker), true);

    expect(screen.getByRole("banner", { hidden: true })).not.toBeVisible();
    expect(document.documentElement).toHaveClass("framed");
    expect(screen.getByText(rest)).toBeVisible();
  });

  it("points nowhere else for the whole suite", () => {
    load(maintenancePage({ since: worker.since }), true);

    expect(screen.queryByText(rest)).not.toBeInTheDocument();
  });
});

describe("the maintenance page, as time passes", () => {
  const reload = vi.fn();
  const fetch = vi.fn();
  const url = "https://worker.example/workers?q=ada";

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T09:55:00Z"));
    vi.stubGlobal("location", { href: url, reload });
    vi.stubGlobal("fetch", fetch);
    fetch.mockResolvedValue({ status: 503 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    reload.mockReset();
    fetch.mockReset();
  });

  /** Loads the page as the browser would, its scripts and all. */
  function load(html: string) {
    show(html);
    runScripts(html);
  }

  it("fills its bar from when it started to when it's expected back, and says how long is left", () => {
    load(maintenancePage(worker));
    const bar = screen.getByRole("progressbar", {
      name: "Time until it’s expected back",
    });

    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar).toHaveAttribute("aria-valuenow", "37");
    expect(page.body).toHaveTextContent("· in 1 h 35 min");

    vi.advanceTimersByTime(5 * 60_000);

    expect(bar).toHaveAttribute("aria-valuenow", "40");
    expect(page.body).toHaveTextContent("· in 1 h 30 min");

    vi.advanceTimersByTime(90 * 60_000);

    expect(bar).toHaveAttribute("aria-valuenow", "100");
    expect(page.body).toHaveTextContent("· any moment now");
  });

  it("fills its bar as far as when it was served, before any script runs", () => {
    show(maintenancePage(worker));

    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "37",
    );
  });

  it("has no bar to fill without an until", () => {
    load(maintenancePage({ slug: "worker", since: worker.since }));

    vi.advanceTimersByTime(5_000);

    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toHaveTextContent(
      "Next check in 55 s.",
    );
  });

  it("counts down to its next check", () => {
    load(maintenancePage(worker));
    const footer = screen.getByRole("contentinfo");

    expect(footer).toBeVisible();
    expect(footer).toHaveTextContent(
      "This page checks again every minute and opens Worker when it’s back. Next check in 60 s.",
    );

    vi.advanceTimersByTime(15_000);

    expect(footer).toHaveTextContent("Next check in 45 s.");
  });

  it("checks again each minute, staying while it's still under maintenance", async () => {
    load(maintenancePage(worker));

    await vi.advanceTimersByTimeAsync(59_000);
    expect(fetch).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1_000);

    expect(fetch).toHaveBeenCalledExactlyOnceWith(url, {
      method: "HEAD",
      cache: "no-store",
      redirect: "manual",
    });
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole("contentinfo")).toHaveTextContent(
      "Next check in 60 s.",
    );
  });

  it("opens the App once it answers again, even with a redirect to sign in", async () => {
    fetch.mockResolvedValueOnce({ status: 503 });
    fetch.mockResolvedValueOnce({ status: 0, type: "opaqueredirect" });
    load(maintenancePage(worker));

    await vi.advanceTimersByTimeAsync(60_000);
    expect(reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(reload).toHaveBeenCalledOnce();
  });

  it("stays when the check fails or the server errs", async () => {
    fetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    fetch.mockResolvedValueOnce({ status: 502 });
    fetch.mockResolvedValueOnce({ status: 200 });
    load(maintenancePage(worker));

    await vi.advanceTimersByTimeAsync(120_000);
    expect(reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(reload).toHaveBeenCalledOnce();
  });
});

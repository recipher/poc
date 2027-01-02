import { afterEach, describe, expect, it, vi } from "vitest";

// `GET /planned-maintenance`, which the Shell polls (ADR 0054). The root's
// middleware (the maintenance step, sign-in) runs before it, as for any
// route; this is what it answers once through.

vi.mock("sst", () => ({
  Resource: Object.fromEntries(
    [
      "Home",
      "Worker",
      "Account",
      "Holidays",
      "Entities",
      "Time",
      "Track",
      "Files",
      "Access",
      "Service",
      "Inbox",
      "Settings",
      "Payroll",
      "Expenses",
    ].map((name) => [
      name,
      { url: `https://poc-${name.toLowerCase()}.example` },
    ]),
  ),
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

/** The route's loader, loaded afresh with `POC_MAINTENANCE` set to `maintenance`. */
async function plannedLoader(maintenance: object) {
  vi.stubEnv("POC_MAINTENANCE", JSON.stringify(maintenance));
  vi.resetModules();
  return (await import("./planned-maintenance")).loader;
}

describe("GET /planned-maintenance", () => {
  it("answers with what's planned, the suite's and each App's", async () => {
    const suite = { at: "2099-06-01T18:00:00Z", until: "2099-06-01T20:00:00Z" };
    const worker = { at: "2099-05-01T09:00:00Z", message: "Moving Worker." };
    const loader = await plannedLoader({
      apps: { account: { since: "2026-12-10T09:00:00Z" } },
      planned: { suite, apps: { worker } },
    });

    const response = await loader();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      planned: { suite, apps: { worker } },
    });
  });

  it("answers with nothing planned when nothing is", async () => {
    const loader = await plannedLoader({});

    const response = await loader();

    expect(await response.json()).toEqual({ planned: { apps: {} } });
  });

  it("isn't kept by a cache, so each poll asks afresh", async () => {
    const loader = await plannedLoader({});

    const response = await loader();

    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});

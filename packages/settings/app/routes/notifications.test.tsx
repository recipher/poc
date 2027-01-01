import { fakeNotifications } from "@poc/notifications/testing";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { VisibleApps } from "@poc/chrome/apps";

import { renderPage } from "../test/render-page";

const novu = vi.hoisted(() => ({
  fake: undefined as
    | ReturnType<typeof import("@poc/notifications/testing").fakeNotifications>
    | undefined,
}));

vi.mock("@poc/notifications/novu", () => ({
  openNotifications: () => novu.fake!.client,
}));

const notifications = {
  subscriberId: "ada@example.com",
  subscriberHash: "ada-hash",
  applicationIdentifier: "novu-app",
  apiUrl: "http://localhost:3000",
  socketUrl: "http://localhost:3002",
};

beforeEach(() => {
  novu.fake = fakeNotifications([], {
    "worker-changed": { inApp: true, email: false },
    "account-changed": { inApp: false, email: false },
    "holidays-sync-finished": { inApp: true, email: false },
  });
});

function rows() {
  const table = screen.getByRole("table", { name: "Notification preferences" });
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[0]!.textContent);
}

function inApp(app: string) {
  return screen.getByRole("switch", { name: `${app}: In-app` });
}

function email(app: string) {
  return screen.getByRole("switch", { name: `${app}: Email` });
}

function columns() {
  const table = screen.getByRole("table", { name: "Notification preferences" });
  return within(table)
    .getAllByRole("columnheader")
    .map((header) => header.textContent);
}

async function renderLoaded(visibleApps: VisibleApps = ["worker", "account"]) {
  renderPage("/notifications", {}, { notifications, visibleApps });
  await waitFor(() => expect(inApp("Worker")).toBeEnabled());
}

describe("the Notifications tab", () => {
  it("says Notifications aren't set up here on a stage without Novu", async () => {
    renderPage("/notifications");

    expect(
      await screen.findByText("Notifications aren’t set up here."),
    ).toBeVisible();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("has a row for Worker and Account, each with an In-app and an Email switch, for an Account Owner", async () => {
    await renderLoaded();

    expect(columns()).toEqual(["App", "In-app", "Email"]);
    expect(rows()).toEqual(["Worker", "Account"]);
    expect(inApp("Account")).toBeVisible();
    expect(email("Account")).toBeVisible();
    expect(screen.getAllByRole("switch")).toHaveLength(4);
  });

  it("adds Holidays for an Administrator", async () => {
    await renderLoaded(["worker", "account", "holidays", "access", "service"]);

    expect(rows()).toEqual(["Worker", "Account", "Holidays"]);
    expect(inApp("Holidays")).toBeChecked();
  });

  it("has a row for Files, for whoever sees it, whose Email is on until turned off (ADR 0116)", async () => {
    novu.fake = fakeNotifications([], {
      "files-changed": { inApp: true, email: true },
    });
    const user = userEvent.setup();
    renderPage(
      "/notifications",
      {},
      { notifications, visibleApps: ["files"], sendsEmail: true },
    );
    await waitFor(() => expect(email("Files")).toBeEnabled());

    expect(rows()).toEqual(["Files"]);
    expect(inApp("Files")).toBeChecked();
    expect(email("Files")).toBeChecked();

    await user.click(email("Files"));

    expect(novu.fake.calls.updatePreference).toEqual([
      { workflow: "files-changed", channel: "email", enabled: false },
    ]);
  });

  it("has a row for Legal Entities, for whoever sees it", async () => {
    novu.fake = fakeNotifications([], {
      "entities-changed": { inApp: true, email: false },
    });
    renderPage(
      "/notifications",
      {},
      { notifications, visibleApps: ["entities"], sendsEmail: true },
    );
    await waitFor(() => expect(inApp("Legal Entities")).toBeEnabled());

    expect(rows()).toEqual(["Legal Entities"]);
    expect(inApp("Legal Entities")).toBeChecked();
    expect(email("Legal Entities")).not.toBeChecked();
  });

  describe("for requests to decide (ADR 0126)", () => {
    const requests = "Time off requests";

    beforeEach(() => {
      novu.fake = fakeNotifications([], {
        "time-off": { inApp: false, email: true },
      });
    });

    it("has a row of its own after Time's, saying what it covers, for whoever may decide some, with In-app on and Email off whatever they chose for Time", async () => {
      renderPage(
        "/notifications",
        {},
        {
          notifications,
          visibleApps: ["worker", "time", "account"],
          decidesRequests: true,
        },
      );
      await waitFor(() => expect(inApp(requests)).toBeEnabled());

      expect(rows()).toEqual([
        "Worker",
        "Time",
        "Time off requestsRequests you may decide, and reminders of them",
        "Account",
      ]);
      expect(inApp(requests)).toBeChecked();
      expect(inApp(requests)).toHaveAccessibleDescription(
        "Requests you may decide, and reminders of them",
      );
      expect(email(requests)).not.toBeChecked();
      expect(inApp("Time")).not.toBeChecked();
      expect(email("Time")).toBeChecked();
    });

    it("turns off on its own, leaving Time as it was", async () => {
      const user = userEvent.setup();
      renderPage(
        "/notifications",
        {},
        { notifications, visibleApps: ["time"], decidesRequests: true },
      );
      await waitFor(() => expect(inApp(requests)).toBeEnabled());

      await user.click(inApp(requests));

      expect(await screen.findByText("Saved")).toHaveRole("status");
      expect(novu.fake!.calls.updatePreference).toEqual([
        { workflow: "time-requests", channel: "inApp", enabled: false },
      ]);
    });

    it("has no such row for whoever may decide none, or doesn't see Time", async () => {
      renderPage(
        "/notifications",
        {},
        { notifications, visibleApps: ["worker", "time"] },
      );
      await waitFor(() => expect(inApp("Time")).toBeEnabled());

      expect(rows()).toEqual(["Worker", "Time"]);
    });
  });

  it("has a row only for each App the User sees: a Worker's, Worker", async () => {
    await renderLoaded(["worker"]);

    expect(rows()).toEqual(["Worker"]);
  });

  it("has no rows while FGA is unavailable, saying so, with a retry", async () => {
    renderPage(
      "/notifications",
      {},
      { notifications, visibleApps: "unavailable" },
    );

    expect(await screen.findByText("Couldn’t load your Apps.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("disables the switches until the User's preferences have loaded", async () => {
    const release = novu.fake!.hold("preferences");
    renderPage("/notifications", {}, { notifications });

    const worker = await screen.findByRole("switch", {
      name: "Worker: In-app",
    });
    expect(worker).toBeDisabled();
    expect(inApp("Account")).toBeDisabled();

    expect(email("Worker")).toBeDisabled();
    expect(email("Account")).toBeDisabled();

    release();

    await waitFor(() => expect(worker).toBeEnabled());
    expect(inApp("Account")).toBeEnabled();
    expect(email("Worker")).toBeEnabled();
    expect(email("Account")).toBeEnabled();
  });

  // infra/novu.ts' `emailStages`: a stage with Novu may not send email yet.
  it("disables the Email column, showing it off, on a stage that doesn't send email, saying so", async () => {
    novu.fake = fakeNotifications([], {
      "worker-changed": { inApp: true, email: true },
    });
    renderPage("/notifications", {}, { notifications, sendsEmail: false });
    await waitFor(() => expect(inApp("Worker")).toBeEnabled());

    expect(email("Worker")).toBeDisabled();
    expect(email("Worker")).not.toBeChecked();
    expect(email("Account")).toBeDisabled();
    expect(
      screen.getByText(
        "Email isn’t set up here, so Notifications come in the app only.",
      ),
    ).toBeVisible();
  });

  it("shows each App's Email preference as Novu holds it", async () => {
    novu.fake = fakeNotifications([], {
      "worker-changed": { inApp: true, email: true },
      "account-changed": { inApp: true, email: false },
    });
    await renderLoaded();

    expect(email("Worker")).toBeChecked();
    expect(email("Account")).not.toBeChecked();
  });

  it("shows Email off for an App the User hasn't chosen for", async () => {
    novu.fake = fakeNotifications([], {
      "worker-changed": { inApp: true, email: true },
    });
    await renderLoaded();

    expect(email("Worker")).toBeChecked();
    expect(email("Account")).not.toBeChecked();
  });

  it("shows each App's In-app preference as Novu holds it", async () => {
    await renderLoaded();

    expect(inApp("Worker")).toBeChecked();
    expect(inApp("Account")).not.toBeChecked();
  });

  it("shows In-app on for an App the User hasn't chosen for", async () => {
    novu.fake = fakeNotifications([], {
      "worker-changed": { inApp: false, email: false },
    });
    await renderLoaded();

    expect(inApp("Worker")).not.toBeChecked();
    expect(inApp("Account")).toBeChecked();
  });

  it("says so when the preferences can't load, leaving the switches disabled", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("Novu is down");
    novu.fake!.failures.preferences = failure;
    renderPage("/notifications", {}, { notifications });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Couldn’t load your Notification preferences.",
    );
    expect(alert).not.toHaveTextContent("Novu is down");
    expect(logged).toHaveBeenCalledWith(expect.any(String), failure);
    expect(inApp("Worker")).toBeDisabled();

    novu.fake!.failures = {};
    await userEvent.click(
      within(alert).getByRole("button", { name: "Try again" }),
    );
    await waitFor(() => expect(inApp("Worker")).toBeEnabled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("saves a switch the moment it's flipped, showing it flipped at once, then a Saved toast", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    const release = novu.fake!.hold("updatePreference");

    await user.click(inApp("Worker"));

    expect(inApp("Worker")).not.toBeChecked();
    release();
    expect(await screen.findByText("Saved")).toHaveRole("status");
    expect(inApp("Worker")).not.toBeChecked();
    expect(novu.fake!.calls.updatePreference).toEqual([
      { workflow: "worker-changed", channel: "inApp", enabled: false },
    ]);
    expect(novu.fake!.preferences["worker-changed"]).toEqual({
      inApp: false,
      email: false,
    });
  });

  it("turns an App back on", async () => {
    const user = userEvent.setup();
    await renderLoaded();

    await user.click(inApp("Account"));

    expect(await screen.findByText("Saved")).toHaveRole("status");
    expect(inApp("Account")).toBeChecked();
    expect(novu.fake!.calls.updatePreference).toEqual([
      { workflow: "account-changed", channel: "inApp", enabled: true },
    ]);
  });

  it("saves an Email switch as In-app's saves, leaving In-app as it was", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    const release = novu.fake!.hold("updatePreference");

    await user.click(email("Worker"));

    expect(email("Worker")).toBeChecked();
    release();
    expect(await screen.findByText("Saved")).toHaveRole("status");
    expect(email("Worker")).toBeChecked();
    expect(inApp("Worker")).toBeChecked();
    expect(novu.fake!.calls.updatePreference).toEqual([
      { workflow: "worker-changed", channel: "email", enabled: true },
    ]);
    expect(novu.fake!.preferences["worker-changed"]).toEqual({
      inApp: true,
      email: true,
    });
  });

  it("puts an Email switch back, with an error toast, when saving fails", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("Novu is down");
    novu.fake!.failures.updatePreference = failure;

    await user.click(email("Account"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t save your Notification preferences. Try again.",
    );
    expect(logged).toHaveBeenCalledWith(failure);
    expect(email("Account")).not.toBeChecked();
    expect(novu.fake!.preferences["account-changed"]).toEqual({
      inApp: false,
      email: false,
    });
  });

  it("puts the switch back, with an error toast, when saving fails", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("Novu is down");
    novu.fake!.failures.updatePreference = failure;

    await user.click(inApp("Worker"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t save your Notification preferences. Try again.",
    );
    expect(logged).toHaveBeenCalledWith(failure);
    expect(inApp("Worker")).toBeChecked();
    expect(novu.fake!.preferences["worker-changed"]).toEqual({
      inApp: true,
      email: false,
    });
  });
});

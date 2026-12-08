import { fakeNotifications } from "@poc/notifications/testing";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderPage } from "../test/render-page";

const novu = vi.hoisted(() => ({
  fake: undefined as
    | ReturnType<typeof import("@poc/notifications/testing").fakeNotifications>
    | undefined,
}));

// The User's Notification preferences, in memory rather than on Novu.
vi.mock("@poc/notifications/novu", () => ({
  openNotifications: () => novu.fake!.client,
}));

/** What the root hands the pages to open the User's Notifications. */
const notifications = {
  subscriberId: "ada@example.com",
  subscriberHash: "ada-hash",
  applicationIdentifier: "novu-app",
  apiUrl: "http://localhost:3000",
  socketUrl: "http://localhost:3002",
};

beforeEach(() => {
  // As Novu holds them: Worker's In-app on, Account's turned off.
  novu.fake = fakeNotifications([], {
    "worker-changed": { inApp: true, email: false },
    "account-changed": { inApp: false, email: false },
    "holidays-sync-finished": { inApp: true, email: false },
  });
});

/** The table's rows below its header: each App's name. */
function rows() {
  const table = screen.getByRole("table", { name: "Notification preferences" });
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[0]!.textContent);
}

/** The In-app switch on `app`'s row. */
function inApp(app: string) {
  return screen.getByRole("switch", { name: `${app}: In-app` });
}

/** The Notifications tab, once the User's preferences have loaded. */
async function renderLoaded(roles: string[] = []) {
  renderPage("/notifications", {}, { notifications, roles });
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

  it("has a row for Worker and Account, each with an In-app switch, for a User without a role", async () => {
    await renderLoaded();

    expect(rows()).toEqual(["Worker", "Account"]);
    expect(inApp("Account")).toBeVisible();
    expect(screen.getAllByRole("switch")).toHaveLength(2);
  });

  it("adds Holidays for an Administrator", async () => {
    await renderLoaded(["administrator"]);

    expect(rows()).toEqual(["Worker", "Account", "Holidays"]);
    expect(inApp("Holidays")).toBeChecked();
  });

  it("disables the switches until the User's preferences have loaded", async () => {
    const release = novu.fake!.hold("preferences");
    renderPage("/notifications", {}, { notifications });

    const worker = await screen.findByRole("switch", {
      name: "Worker: In-app",
    });
    expect(worker).toBeDisabled();
    expect(inApp("Account")).toBeDisabled();

    release();

    await waitFor(() => expect(worker).toBeEnabled());
    expect(inApp("Account")).toBeEnabled();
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
    novu.fake!.failures.preferences = new Error("Novu is down");
    renderPage("/notifications", {}, { notifications });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t load your Notification preferences: Novu is down",
    );
    expect(inApp("Worker")).toBeDisabled();
  });

  it("saves a switch the moment it's flipped, showing it flipped at once, then a Saved toast", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    const release = novu.fake!.hold("updatePreference");

    await user.click(inApp("Worker"));

    expect(inApp("Worker")).not.toBeChecked();
    release();
    expect(await screen.findByRole("status")).toHaveTextContent("Saved");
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

    expect(await screen.findByRole("status")).toHaveTextContent("Saved");
    expect(inApp("Account")).toBeChecked();
    expect(novu.fake!.calls.updatePreference).toEqual([
      { workflow: "account-changed", channel: "inApp", enabled: true },
    ]);
  });

  it("puts the switch back, with an error toast, when saving fails", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    novu.fake!.failures.updatePreference = new Error("Novu is down");

    await user.click(inApp("Worker"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't save: Novu is down",
    );
    expect(inApp("Worker")).toBeChecked();
    expect(novu.fake!.preferences["worker-changed"]).toEqual({
      inApp: true,
      email: false,
    });
  });
});

import type { VisibleApps } from "@poc/chrome/apps";
import { aNotification, fakeNotifications } from "@poc/notifications/testing";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { navigateTo, router } from "../testing/next";
import { renderPage, settings, shellOrigin } from "../testing/render";
import InboxPage from "./page";

const everyApp: VisibleApps = [
  "worker",
  "account",
  "holidays",
  "access",
  "service",
];

const owners: VisibleApps = ["worker", "account"];

vi.mock("next/navigation", () => import("../testing/next"));
vi.mock("next/link", () => import("../testing/next"));

const novu = vi.hoisted(() => ({
  fake: undefined as
    | ReturnType<typeof import("@poc/notifications/testing").fakeNotifications>
    | undefined,
}));

// The User's Notifications, in memory rather than on Novu.
vi.mock("@poc/notifications/novu", () => ({
  openNotifications: () => novu.fake!.client,
}));

const acme = aNotification({
  id: "acme",
  subject: "Acme Ltd",
  body: "Bob Okafor changed Plan and Seats.",
  app: "account",
  path: "/accounts/7/changes",
  createdAt: "2026-12-07T10:00:00.000Z",
});
const nadia = aNotification({
  id: "nadia",
  subject: "Nadia Notify",
  body: "Bob Okafor added you as a Worker.",
  app: "worker",
  path: "/workers/3",
  read: true,
  createdAt: "2026-12-07T09:00:00.000Z",
});

beforeEach(() => {
  navigateTo("/");
  novu.fake = fakeNotifications([nadia, acme]);
});

afterEach(() => {
  vi.useRealTimers();
});

function list() {
  return within(screen.getByRole("list", { name: "Notifications" }));
}

describe("the Inbox", () => {
  it("opens with Inbox as the page's one h1, in its App header", async () => {
    renderPage(<InboxPage />);
    await screen.findByRole("list", { name: "Notifications" });

    expect(
      screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent),
    ).toEqual(["Inbox"]);
    expect(
      within(screen.getByRole("banner")).getByRole("heading", { level: 1 }),
    ).toHaveTextContent("Inbox");
  });

  it("lists every Notification, newest first", async () => {
    renderPage(<InboxPage />);

    await screen.findByRole("list", { name: "Notifications" });
    expect(
      list()
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Acme LtdBob Okafor changed Plan and Seats.",
      "Nadia NotifyBob Okafor added you as a Worker.",
    ]);
  });

  it("leaves out the Notifications that are done", async () => {
    novu.fake = fakeNotifications([acme, { ...nadia, done: true }]);
    renderPage(<InboxPage />);

    await screen.findByRole("list", { name: "Notifications" });
    expect(list().getAllByRole("link")).toHaveLength(1);
  });

  it("says the Inbox keeps the last 90 days", () => {
    renderPage(<InboxPage />);

    expect(screen.getByText("The Inbox keeps the last 90 days.")).toBeVisible();
  });
});

describe("choosing an App", () => {
  function rail() {
    return within(screen.getByRole("navigation", { name: "Inbox folders" }));
  }

  it("offers All Apps and each App Notifications come from, in the address", async () => {
    navigateTo("/?page=2");
    renderPage(<InboxPage />);

    expect(rail().getByRole("link", { name: /^All Apps/ })).toHaveAttribute(
      "href",
      "/",
    );
    expect(rail().getByRole("link", { name: /^Worker/ })).toHaveAttribute(
      "href",
      "/?app=worker",
    );
    expect(rail().getByRole("link", { name: /^Account/ })).toHaveAttribute(
      "href",
      "/?app=account",
    );
    expect(rail().getAllByRole("link")).toHaveLength(4);
    expect(rail().getByRole("link", { name: /^All Apps/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("shows only that App's Notifications, without naming the App", async () => {
    navigateTo("/?app=account");
    renderPage(<InboxPage />);

    await screen.findByRole("list", { name: "Notifications" });
    const rows = list().getAllByRole("listitem");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent("Acme Ltd");
    expect(rows[0]).not.toHaveTextContent("Account");
    expect(rail().getByRole("link", { name: /^Account/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("shows All Apps for an App Notifications don't come from", async () => {
    navigateTo("/?app=inbox");
    renderPage(<InboxPage />);

    await screen.findByRole("list", { name: "Notifications" });
    expect(list().getAllByRole("listitem")).toHaveLength(2);
    expect(novu.fake!.calls.list).toEqual([
      { page: 1, app: undefined, unread: false },
    ]);
  });

  it("offers an Administrator a Holidays folder, after Account", () => {
    renderPage(<InboxPage />, {
      settings,
      shellOrigin,
      visibleApps: everyApp,
    });

    expect(
      rail()
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["All Apps", "Worker", "Account", "Holidays", "Done"]);
    expect(rail().getByRole("link", { name: /^Holidays/ })).toHaveAttribute(
      "href",
      "/?app=holidays",
    );
  });

  it.each([
    ["files", "Files"],
    ["entities", "Legal Entities"],
  ] as const)("offers whoever sees %s a %s folder", (app, name) => {
    renderPage(<InboxPage />, { settings, shellOrigin, visibleApps: [app] });

    expect(
      rail().getByRole("link", { name: new RegExp(`^${name}`) }),
    ).toHaveAttribute("href", `/?app=${app}`);
  });

  it("offers anyone else no Holidays folder", () => {
    renderPage(<InboxPage />, { settings, shellOrigin, visibleApps: owners });

    expect(rail().queryByRole("link", { name: /^Holidays/ })).toBeNull();
  });

  it("offers a folder only for each App the User sees: a Worker's, Worker", () => {
    renderPage(<InboxPage />, {
      settings,
      shellOrigin,
      visibleApps: ["worker"],
    });

    expect(
      rail()
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["All Apps", "Worker", "Done"]);
  });

  it("offers no App folders while FGA is unavailable", () => {
    renderPage(<InboxPage />, {
      settings,
      shellOrigin,
      visibleApps: "unavailable",
    });

    expect(
      rail()
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["All Apps", "Done"]);
  });

  it("shows anyone else All Apps for Holidays, and counts none of its", async () => {
    navigateTo("/?app=holidays");
    renderPage(<InboxPage />, { settings, shellOrigin, visibleApps: owners });

    await screen.findByRole("list", { name: "Notifications" });
    expect(novu.fake!.calls.list).toEqual([
      { page: 1, app: undefined, unread: false },
    ]);
    expect(novu.fake!.calls.unreadCounts).toEqual([["worker", "account"]]);
  });

  it("shows an Administrator Holidays' Notifications, and counts them", async () => {
    navigateTo("/?app=holidays");
    renderPage(<InboxPage />, {
      settings,
      shellOrigin,
      visibleApps: everyApp,
    });

    await waitFor(() =>
      expect(novu.fake!.calls.list).toEqual([
        { page: 1, app: "holidays", unread: false },
      ]),
    );
    expect(novu.fake!.calls.unreadCounts).toEqual([
      ["worker", "account", "holidays"],
    ]);
  });

  it("keeps the App when paging", async () => {
    novu.fake = fakeNotifications(
      Array.from({ length: 12 }, (_, n) =>
        aNotification({ id: `w${n}`, app: "worker", path: `/workers/${n}` }),
      ),
    );
    navigateTo("/?app=worker");
    renderPage(<InboxPage />);

    const pager = await screen.findByRole("navigation", { name: "Pages" });
    expect(
      within(pager).getByRole("link", { name: "Next page" }),
    ).toHaveAttribute("href", "/?app=worker&page=2");
  });
});

describe("on a small screen", () => {
  it("chooses the App from a select, keeping Unread", async () => {
    const user = userEvent.setup();
    navigateTo("/?unread=true&page=2");
    renderPage(<InboxPage />);

    const select = screen.getByRole("combobox", { name: "Folder" });
    expect(select).toHaveTextContent("All Apps");
    await user.click(select);
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["All Apps", "Worker", "Account", "Done"]);
    await user.click(screen.getByRole("option", { name: "Worker" }));

    expect(router.push).toHaveBeenCalledWith("/?app=worker&unread=true", {
      scroll: false,
    });
  });

  it("shows the chosen App", () => {
    navigateTo("/?app=account");
    renderPage(<InboxPage />);

    expect(screen.getByRole("combobox", { name: "Folder" })).toHaveTextContent(
      "Account",
    );
  });
});

describe("Unread", () => {
  const worker = (id: string, read: boolean) =>
    aNotification({ id, subject: id, app: "worker", path: "/workers/1", read });

  it("narrows the chosen App to its unread Notifications", async () => {
    novu.fake = fakeNotifications([
      worker("Unread Worker", false),
      worker("Read Worker", true),
      acme,
    ]);
    navigateTo("/?app=worker&unread=true");
    renderPage(<InboxPage />);

    await screen.findByRole("list", { name: "Notifications" });
    expect(
      list()
        .getAllByRole("listitem")
        .map((row) => row.querySelector("a span")?.textContent),
    ).toEqual(["Unread Worker"]);
    expect(screen.getByRole("button", { name: "Unread" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("toggles on, keeping the App and going to the first page", async () => {
    const user = userEvent.setup();
    navigateTo("/?app=worker&page=2");
    renderPage(<InboxPage />);

    const toggle = screen.getByRole("button", { name: "Unread" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await user.click(toggle);

    expect(router.push).toHaveBeenCalledWith("/?app=worker&unread=true", {
      scroll: false,
    });
  });

  it("toggles off", async () => {
    const user = userEvent.setup();
    navigateTo("/?unread=true");
    renderPage(<InboxPage />);

    await user.click(screen.getByRole("button", { name: "Unread" }));

    expect(router.push).toHaveBeenCalledWith("/", { scroll: false });
  });

  it("stays on when choosing another App", () => {
    navigateTo("/?unread=true");
    renderPage(<InboxPage />);

    expect(
      within(
        screen.getByRole("navigation", { name: "Inbox folders" }),
      ).getByRole("link", { name: /^Worker/ }),
    ).toHaveAttribute("href", "/?app=worker&unread=true");
  });
});

describe("the rail's counts", () => {
  it("shows how many are unread in all and from each App, from one call", async () => {
    novu.fake = fakeNotifications([
      acme,
      { ...acme, id: "acme2" },
      { ...acme, id: "acme3", read: true },
      { ...nadia, read: false },
      { ...nadia, id: "nadia2", done: true, read: false },
    ]);
    renderPage(<InboxPage />);

    const rail = within(
      screen.getByRole("navigation", { name: "Inbox folders" }),
    );
    expect(
      await rail.findByRole("link", { name: "All Apps, 3 unread" }),
    ).toBeVisible();
    expect(rail.getByRole("link", { name: "Worker, 1 unread" })).toBeVisible();
    expect(rail.getByRole("link", { name: "Account, 2 unread" })).toBeVisible();
    expect(novu.fake!.calls.unreadCounts).toEqual([["worker", "account"]]);
  });

  it("names no count for an App with nothing unread", async () => {
    novu.fake = fakeNotifications([acme]);
    renderPage(<InboxPage />);

    const rail = within(
      screen.getByRole("navigation", { name: "Inbox folders" }),
    );
    await rail.findByRole("link", { name: "Account, 1 unread" });
    expect(rail.getByRole("link", { name: "Worker" })).toBeVisible();
  });
});

describe("Mark all read", () => {
  it("marks every Notification read in All Apps", async () => {
    const user = userEvent.setup();
    novu.fake = fakeNotifications([acme, { ...nadia, read: false }]);
    renderPage(<InboxPage />);

    const button = await screen.findByRole("button", { name: "Mark all read" });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);

    expect(novu.fake!.calls.markAllRead).toEqual([undefined]);
    await waitFor(() =>
      expect(
        screen.getByRole("link", { name: "All Apps" }),
      ).toBeInTheDocument(),
    );
    expect(button).toBeDisabled();
  });

  it("marks only the chosen App's read", async () => {
    const user = userEvent.setup();
    novu.fake = fakeNotifications([acme, { ...nadia, read: false }]);
    navigateTo("/?app=worker");
    renderPage(<InboxPage />);

    const button = await screen.findByRole("button", {
      name: "Mark all read in Worker",
    });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);

    expect(novu.fake!.calls.markAllRead).toEqual(["worker"]);
    expect(
      await screen.findByRole("link", { name: "All Apps, 1 unread" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Account, 1 unread" }),
    ).toBeVisible();
    expect(novu.fake!.notifications.find(({ id }) => id === "acme")?.read).toBe(
      false,
    );
  });

  it("is disabled with nothing unread in the App", async () => {
    navigateTo("/?app=worker");
    renderPage(<InboxPage />);

    await screen.findByRole("link", { name: "Account, 1 unread" });
    expect(
      screen.getByRole("button", { name: "Mark all read in Worker" }),
    ).toBeDisabled();
  });
});

describe("live", () => {
  const arrival = aNotification({
    id: "new",
    subject: "Newly Ltd",
    body: "Carol Diaz made you the Owner of Newly Ltd.",
    app: "account",
    path: "/accounts/9",
    createdAt: "2026-12-07T11:00:00.000Z",
  });

  it("shows a new Notification that fits, and updates the counts", async () => {
    renderPage(<InboxPage />);
    await screen.findByRole("link", { name: "All Apps, 1 unread" });

    act(() => novu.fake!.receive(arrival));

    expect(
      await list().findByRole("link", { name: /Newly Ltd/ }),
    ).toBeVisible();
    expect(list().getAllByRole("listitem")[0]).toHaveTextContent("Newly Ltd");
    expect(
      await screen.findByRole("link", { name: "All Apps, 2 unread" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Account, 2 unread" }),
    ).toBeVisible();
  });

  it("doesn't show one that doesn't fit, but updates the counts", async () => {
    navigateTo("/?app=worker");
    renderPage(<InboxPage />);
    await screen.findByRole("link", { name: "All Apps, 1 unread" });

    act(() => novu.fake!.receive(arrival));

    expect(
      await screen.findByRole("link", { name: "All Apps, 2 unread" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Account, 2 unread" }),
    ).toBeVisible();
    expect(list().queryByRole("link", { name: /Newly Ltd/ })).toBeNull();
  });

  it("marks the list as connected while arrivals come live", async () => {
    renderPage(<InboxPage />);
    const notifications = screen.getByRole("region", {
      name: "Notifications",
    });
    expect(notifications).not.toHaveAttribute("data-connected");

    act(() => novu.fake!.connect());

    expect(notifications).toHaveAttribute("data-connected", "true");
  });

  it("updates the counts when Notifications are read elsewhere", async () => {
    renderPage(<InboxPage />);
    await screen.findByRole("link", { name: "All Apps, 1 unread" });

    // Another tab marks them all read.
    await act(() => novu.fake!.client.markAllRead(undefined));

    expect(await screen.findByRole("link", { name: "All Apps" })).toBeVisible();
  });

  it("refreshes the rows when Notifications are read elsewhere", async () => {
    navigateTo("/?unread=true");
    renderPage(<InboxPage />);
    await screen.findByRole("list", { name: "Notifications" });
    expect(list().getByRole("link", { name: /Acme Ltd/ })).toBeVisible();

    // The bell, or a toast, marks it read.
    await act(() => novu.fake!.client.markRead("acme"));

    expect(await screen.findByText("You’re all caught up")).toBeInTheDocument();
  });
});

describe("a row", () => {
  it("links to its record's Shell URL, naming its App and when", async () => {
    vi.useFakeTimers({
      now: new Date("2026-12-07T12:00:00.000Z"),
      toFake: ["Date"],
    });
    renderPage(<InboxPage />);

    await screen.findByRole("list", { name: "Notifications" });
    const [acmeRow] = list().getAllByRole("listitem");
    const link = within(acmeRow).getByRole("link");
    expect(link).toHaveAttribute(
      "href",
      "https://platform.example/account/accounts/7/changes",
    );
    expect(link).toHaveAttribute("target", "_top");
    expect(acmeRow).toHaveTextContent("Account");
    expect(acmeRow).toHaveTextContent("2 hours ago");
  });

  it("marks the Notification read when clicked", async () => {
    // jsdom can't follow the link.
    const stay = (event: Event) => event.preventDefault();
    document.addEventListener("click", stay);
    const user = userEvent.setup();
    renderPage(<InboxPage />);

    await user.click(await screen.findByRole("link", { name: /Acme Ltd/ }));

    await waitFor(() => expect(novu.fake!.calls.markRead).toEqual(["acme"]));
    expect(novu.fake!.notifications.find(({ id }) => id === "acme")?.read).toBe(
      true,
    );
    document.removeEventListener("click", stay);
  });

  it("is a disabled link in Isolation, with no Shell to open it in", async () => {
    renderPage(<InboxPage />, { settings });

    const link = await screen.findByRole("link", { name: /Acme Ltd/ });
    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(link).not.toHaveAttribute("href");
  });
});

describe("paging", () => {
  function many() {
    return Array.from({ length: 25 }, (_, n) =>
      aNotification({
        id: `n${n + 1}`,
        subject: `Change ${n + 1}`,
        createdAt: new Date(Date.UTC(2026, 11, 7, 0, 60 - n)).toISOString(),
      }),
    );
  }

  function subjects() {
    return list()
      .getAllByRole("link")
      .map((link) => link.textContent?.match(/^Change \d+/)?.[0]);
  }

  it("shows 10 to a page", async () => {
    novu.fake = fakeNotifications(many());
    renderPage(<InboxPage />);

    await screen.findByRole("list", { name: "Notifications" });
    expect(subjects()).toEqual([
      "Change 1",
      "Change 2",
      "Change 3",
      "Change 4",
      "Change 5",
      "Change 6",
      "Change 7",
      "Change 8",
      "Change 9",
      "Change 10",
    ]);
    const pager = screen.getByRole("navigation", { name: "Pages" });
    expect(pager).toHaveTextContent("1 to 10 of 25");
    expect(
      within(pager).getByRole("link", { name: "Next page" }),
    ).toHaveAttribute("href", "/?page=2");
  });

  it("shows the page the address names", async () => {
    novu.fake = fakeNotifications(many());
    navigateTo("/?page=3");
    renderPage(<InboxPage />);

    await screen.findByRole("list", { name: "Notifications" });
    expect(subjects()).toEqual([
      "Change 21",
      "Change 22",
      "Change 23",
      "Change 24",
      "Change 25",
    ]);
    const pager = screen.getByRole("navigation", { name: "Pages" });
    expect(pager).toHaveTextContent("21 to 25 of 25");
    expect(
      within(pager).getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", "/?page=2");
  });

  it("goes to the last page from one past the end", async () => {
    novu.fake = fakeNotifications(many());
    navigateTo("/?page=9");
    renderPage(<InboxPage />);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/?page=3", {
        scroll: false,
      }),
    );
  });
});

describe("with nothing to show", () => {
  it("says when they couldn't be loaded, never why, and tries again", async () => {
    const user = userEvent.setup();
    const load = novu.fake!.client.list;
    const down = new Error("Novu is down");
    novu.fake!.client.list = () => Promise.reject(down);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    renderPage(<InboxPage />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn’t load Notifications");
    expect(alert).not.toHaveTextContent("Novu is down");
    expect(logged).toHaveBeenCalledExactlyOnceWith(down);

    novu.fake!.client.list = load;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Acme Ltd")).toBeVisible();
  });

  it("still says so while it tries again, never showing the folder before's rows", async () => {
    const user = userEvent.setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderPage(<InboxPage />);
    expect(await screen.findByText("Acme Ltd")).toBeVisible();

    novu.fake!.client.list = () => Promise.reject(new Error("Novu is down"));
    navigateTo("/?app=worker");
    // Any change draws the page again, now at the new address.
    await user.click(screen.getByRole("checkbox", { name: "Select Acme Ltd" }));
    await screen.findByRole("alert");
    expect(screen.queryByText("Acme Ltd")).toBeNull();

    let fail: (error: Error) => void;
    novu.fake!.client.list = () => new Promise((_, reject) => (fail = reject));
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("button", { name: "Try again" })).toBeDisabled();
    expect(screen.getByRole("alert")).toBeVisible();
    expect(screen.queryByText("Acme Ltd")).toBeNull();

    fail!(new Error("Novu is still down"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled(),
    );
  });

  it("says what will appear, when there are no Notifications", async () => {
    novu.fake = fakeNotifications([]);
    renderPage(<InboxPage />);

    expect(
      await screen.findByText(
        "Changes to the Workers and Accounts you own appear here.",
      ),
    ).toBeVisible();
  });

  it("says nothing has come from an App yet", async () => {
    novu.fake = fakeNotifications([acme]);
    navigateTo("/?app=worker");
    renderPage(<InboxPage />);

    expect(
      await screen.findByText("No Notifications from Worker yet"),
    ).toBeVisible();
  });

  it("says you're all caught up in Unread with nothing unread", async () => {
    novu.fake = fakeNotifications([{ ...acme, read: true }]);
    navigateTo("/?app=account&unread=true");
    renderPage(<InboxPage />);

    expect(await screen.findByText("You’re all caught up")).toBeVisible();
  });

  it("opens nothing on a stage without Novu", () => {
    renderPage(<InboxPage />, { shellOrigin });

    expect(screen.getByText("Notifications aren’t set up here.")).toBeVisible();
    expect(novu.fake!.calls.list).toEqual([]);
  });
});

describe("bulk actions", () => {
  function toolbar() {
    return within(
      screen.getByRole("toolbar", { name: "Notification actions" }),
    );
  }

  it("marks the selected rows read, and the counts follow", async () => {
    const user = userEvent.setup();
    novu.fake = fakeNotifications([
      acme,
      { ...nadia, read: false },
      aNotification({ id: "other", subject: "Other Ltd" }),
    ]);
    renderPage(<InboxPage />);

    await screen.findByRole("link", { name: "All Apps, 3 unread" });
    await user.click(screen.getByRole("checkbox", { name: "Select Acme Ltd" }));
    await user.click(
      screen.getByRole("checkbox", { name: "Select Nadia Notify" }),
    );
    expect(toolbar().getByText("2 selected")).toBeVisible();
    await user.click(toolbar().getByRole("button", { name: "Mark read" }));

    expect(
      await screen.findByRole("link", { name: "All Apps, 1 unread" }),
    ).toBeVisible();
    expect(novu.fake!.calls.markRead).toEqual(["acme", "nadia"]);
    expect(await screen.findByText("Marked 2 Notifications read")).toHaveRole(
      "status",
    );
    expect(screen.queryByText("2 selected")).toBeNull();
    expect(
      screen.getByRole("checkbox", { name: "Select Acme Ltd" }),
    ).not.toBeChecked();
    expect(screen.getByRole("region", { name: "Notifications" })).toHaveFocus();
  });

  it("keeps the rows selected and says so when they can't be marked", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("Novu is down");
    const user = userEvent.setup();
    novu.fake!.client.markDone = () => Promise.reject(failure);
    renderPage(<InboxPage />);

    await user.click(
      await screen.findByRole("checkbox", { name: "Select Acme Ltd" }),
    );
    await user.click(toolbar().getByRole("button", { name: "Mark done" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t mark 1 Notification done. Try again.",
    );
    expect(logged).toHaveBeenCalledWith(failure);
    expect(toolbar().getByText("1 selected")).toBeVisible();
    expect(toolbar().getByRole("button", { name: "Mark done" })).toBeEnabled();
  });

  it("marks the selected rows unread, and the counts follow", async () => {
    const user = userEvent.setup();
    renderPage(<InboxPage />);

    await screen.findByRole("link", { name: "All Apps, 1 unread" });
    await user.click(
      screen.getByRole("checkbox", { name: "Select Nadia Notify" }),
    );
    expect(toolbar().getByText("1 selected")).toBeVisible();
    await user.click(toolbar().getByRole("button", { name: "Mark unread" }));

    expect(
      await screen.findByRole("link", { name: "All Apps, 2 unread" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Worker, 1 unread" }),
    ).toBeVisible();
    expect(novu.fake!.calls.markUnread).toEqual(["nadia"]);
  });

  it("marks the selected rows done, out of the Inbox and read", async () => {
    const user = userEvent.setup();
    renderPage(<InboxPage />);

    await screen.findByRole("link", { name: "All Apps, 1 unread" });
    await user.click(screen.getByRole("checkbox", { name: "Select Acme Ltd" }));
    await user.click(toolbar().getByRole("button", { name: "Mark done" }));

    await waitFor(() =>
      expect(list().getAllByRole("listitem")).toHaveLength(1),
    );
    expect(list().getByRole("listitem")).toHaveTextContent("Nadia Notify");
    expect(await screen.findByRole("link", { name: "All Apps" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Account" })).toBeVisible();
    expect(novu.fake!.calls.markDone).toEqual(["acme"]);
    expect(novu.fake!.notifications.find(({ id }) => id === "acme")).toEqual(
      expect.objectContaining({ read: true, done: true }),
    );
  });

  it("selects every row on the page, and only those", async () => {
    const user = userEvent.setup();
    novu.fake = fakeNotifications(
      Array.from({ length: 12 }, (_, n) =>
        aNotification({
          id: `n${n + 1}`,
          subject: `Change ${n + 1}`,
          createdAt: new Date(Date.UTC(2026, 11, 7, 0, 60 - n)).toISOString(),
        }),
      ),
    );
    renderPage(<InboxPage />);

    const all = await screen.findByRole("checkbox", {
      name: "Select all on this page",
    });
    await screen.findByRole("list", { name: "Notifications" });
    await user.click(all);
    expect(toolbar().getByText("10 selected")).toBeVisible();
    expect(all).toBeChecked();
    await user.click(toolbar().getByRole("button", { name: "Mark read" }));

    expect(
      await screen.findByRole("link", { name: "All Apps, 2 unread" }),
    ).toBeVisible();
    expect(novu.fake!.calls.markRead).toEqual(
      Array.from({ length: 10 }, (_, n) => `n${n + 1}`),
    );
  });

  it("clears the page's selection from select-all", async () => {
    const user = userEvent.setup();
    renderPage(<InboxPage />);

    await user.click(
      await screen.findByRole("checkbox", { name: "Select Acme Ltd" }),
    );
    const all = screen.getByRole("checkbox", {
      name: "Select all on this page",
    });
    expect(all).toBePartiallyChecked();
    await user.click(all);
    expect(toolbar().getByText("2 selected")).toBeVisible();
    await user.click(all);

    expect(toolbar().queryByText(/selected/)).toBeNull();
    expect(
      screen.getByRole("checkbox", { name: "Select Acme Ltd" }),
    ).not.toBeChecked();
  });
});

describe("Done", () => {
  const doneAcme = { ...acme, read: true, done: true };

  function rail() {
    return within(screen.getByRole("navigation", { name: "Inbox folders" }));
  }

  it("is in the rail, below the Apps", () => {
    navigateTo("/?app=worker&unread=true&page=2");
    renderPage(<InboxPage />);

    const done = rail().getAllByRole("link").at(-1);
    expect(done).toHaveAccessibleName("Done");
    expect(done).toHaveAttribute("href", "/?done=true");
    expect(done).not.toHaveAttribute("aria-current");
  });

  it("lists only the Notifications that are done, from every App", async () => {
    novu.fake = fakeNotifications([doneAcme, nadia]);
    navigateTo("/?done=true");
    renderPage(<InboxPage />);

    await screen.findByRole("list", { name: "Notifications" });
    const rows = list().getAllByRole("listitem");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent("Acme Ltd");
    expect(rows[0]).toHaveTextContent("Account");
    expect(rail().getByRole("link", { name: "Done" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(rail().getByRole("link", { name: /^All Apps/ })).not.toHaveAttribute(
      "aria-current",
    );
    expect(novu.fake!.calls.list).toEqual([{ page: 1, done: true }]);
  });

  it("is chosen from the select on a small screen", async () => {
    const user = userEvent.setup();
    navigateTo("/?app=worker&unread=true");
    renderPage(<InboxPage />);

    await user.click(screen.getByRole("combobox", { name: "Folder" }));
    await user.click(screen.getByRole("option", { name: "Done" }));

    expect(router.push).toHaveBeenCalledWith("/?done=true", { scroll: false });
  });

  it("shows in the select while chosen, without Unread", () => {
    navigateTo("/?done=true&unread=true");
    renderPage(<InboxPage />);

    expect(screen.getByRole("combobox", { name: "Folder" })).toHaveTextContent(
      "Done",
    );
    expect(screen.getByRole("button", { name: "Unread" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("says nothing is done yet when it's empty", async () => {
    navigateTo("/?done=true");
    renderPage(<InboxPage />);

    expect(
      await screen.findByText("No Notifications marked done yet"),
    ).toBeVisible();
  });

  it("offers no Mark all read, as everything done is read", async () => {
    novu.fake = fakeNotifications([doneAcme, nadia]);
    navigateTo("/?done=true");
    renderPage(<InboxPage />);

    await screen.findByRole("list", { name: "Notifications" });
    expect(screen.queryByRole("button", { name: /Mark all read/ })).toBeNull();
  });

  it("moves the selected rows back to the Inbox, still read", async () => {
    const user = userEvent.setup();
    novu.fake = fakeNotifications([doneAcme, nadia]);
    navigateTo("/?done=true");
    renderPage(<InboxPage />);

    await user.click(
      await screen.findByRole("checkbox", { name: "Select Acme Ltd" }),
    );
    const toolbar = within(
      screen.getByRole("toolbar", { name: "Notification actions" }),
    );
    expect(toolbar.getByText("1 selected")).toBeVisible();
    expect(
      toolbar.getAllByRole("button").map((button) => button.textContent),
    ).toEqual(["Move to Inbox"]);
    await user.click(toolbar.getByRole("button", { name: "Move to Inbox" }));

    expect(
      await screen.findByText("No Notifications marked done yet"),
    ).toBeVisible();
    expect(novu.fake!.calls.moveToInbox).toEqual(["acme"]);
    expect(novu.fake!.notifications.find(({ id }) => id === "acme")).toEqual(
      expect.objectContaining({ read: true, done: false }),
    );
    expect(
      rail().getByRole("link", { name: /^All Apps/ }),
    ).toHaveAccessibleName("All Apps");
  });

  it("doesn't show a new Notification when it arrives", async () => {
    novu.fake = fakeNotifications([doneAcme]);
    navigateTo("/?done=true");
    renderPage(<InboxPage />);
    await screen.findByRole("list", { name: "Notifications" });

    act(() =>
      novu.fake!.receive(aNotification({ id: "new", subject: "Newly Ltd" })),
    );

    expect(
      await screen.findByRole("link", { name: "All Apps, 1 unread" }),
    ).toBeVisible();
    expect(list().queryByRole("link", { name: /Newly Ltd/ })).toBeNull();
    expect(list().getAllByRole("listitem")).toHaveLength(1);
  });
});

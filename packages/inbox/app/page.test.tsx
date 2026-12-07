import { aNotification, fakeNotifications } from "@poc/notifications/testing";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { navigateTo, router } from "../testing/next";
import { renderPage, settings, shellOrigin } from "../testing/render";
import InboxPage from "./page";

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
  it("lists every Notification, newest first", async () => {
    renderPage(<InboxPage />);

    expect(screen.getByRole("heading", { name: "Inbox" })).toBeVisible();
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

  it("says the Inbox keeps the last 30 days", () => {
    renderPage(<InboxPage />);

    expect(screen.getByText("The Inbox keeps the last 30 days.")).toBeVisible();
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
  /** 25 Notifications, the newest first: Change 1 to Change 25. */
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
    expect(pager).toHaveTextContent("Page 1 of 3");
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
    expect(pager).toHaveTextContent("Page 3 of 3");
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
  it("says what will appear, when there are no Notifications", async () => {
    novu.fake = fakeNotifications([]);
    renderPage(<InboxPage />);

    expect(
      await screen.findByText(
        "Nothing yet: Changes to the Workers and Accounts you own appear here",
      ),
    ).toBeVisible();
  });

  it("opens nothing on a stage without Novu", () => {
    renderPage(<InboxPage />, { shellOrigin });

    expect(screen.getByText("Notifications aren’t set up here.")).toBeVisible();
    expect(novu.fake!.calls.list).toEqual([]);
  });
});

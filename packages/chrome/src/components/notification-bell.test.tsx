import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  type BellNotification,
  type LiveBell,
  NotificationBell,
} from "./notification-bell";

const now = new Date("2026-12-07T12:00:00.000Z");

function aNotification(
  overrides: Partial<BellNotification> = {},
): BellNotification {
  return {
    id: "n1",
    subject: "Acme Ltd",
    body: "Bob Okafor changed Plan and Seats.",
    app: "account",
    read: false,
    createdAt: "2026-12-07T11:55:00.000Z",
    link: { href: "/account/accounts/1/changes" },
    ...overrides,
  };
}

function live(overrides: Partial<LiveBell> = {}): LiveBell {
  return {
    unread: 0,
    connected: true,
    notifications: [],
    loadedAt: now.getTime(),
    inbox: { href: "/inbox" },
    onOpen: vi.fn(),
    onClose: vi.fn(),
    onMarkAllRead: vi.fn(),
    // Navigating themselves, as the Shell's do: jsdom can't follow a link
    // to another document.
    onChoose: vi.fn((_, event) => event.preventDefault()),
    onViewAll: vi.fn((event) => event.preventDefault()),
    ...overrides,
  };
}

function bellButton() {
  return screen.getByRole("button", { name: /^Notifications/ });
}

async function openSheet(bell: LiveBell) {
  const user = userEvent.setup();
  render(<NotificationBell bell={bell} />);
  await user.click(bellButton());
  return { user, sheet: await screen.findByRole("dialog") };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the bell", () => {
  it("shows no badge with nothing unread", () => {
    render(<NotificationBell bell={live({ unread: 0 })} />);

    expect(bellButton()).toHaveAccessibleName("Notifications, 0 unread");
    expect(bellButton()).not.toHaveTextContent(/\d/);
  });

  it("shows the unread count in its badge", () => {
    render(<NotificationBell bell={live({ unread: 7 })} />);

    expect(bellButton()).toHaveAccessibleName("Notifications, 7 unread");
    expect(bellButton()).toHaveTextContent("7");
  });

  it("shows 99+ past 99", () => {
    render(<NotificationBell bell={live({ unread: 100 })} />);

    expect(bellButton()).toHaveTextContent("99+");
    expect(bellButton()).toHaveAccessibleName("Notifications, 100 unread");
  });

  it("says when it's connected", () => {
    const { rerender } = render(
      <NotificationBell bell={live({ connected: false })} />,
    );
    expect(bellButton()).not.toHaveAttribute("data-connected");

    rerender(<NotificationBell bell={live({ connected: true })} />);
    expect(bellButton()).toHaveAttribute("data-connected", "true");
  });

  it("is inert without a client, as in Isolation: disabled, with no badge or sheet", () => {
    render(<NotificationBell />);

    expect(bellButton()).toBeDisabled();
    expect(bellButton()).toHaveAccessibleName("Notifications");
    expect(bellButton()).not.toHaveTextContent(/\d/);
    expect(bellButton()).not.toHaveAttribute("data-connected");
  });
});

describe("the sheet", () => {
  it("opens titled Notifications, asking for the latest each time", async () => {
    const bell = live({ unread: 2 });
    const { sheet } = await openSheet(bell);

    expect(
      within(sheet).getByRole("heading", { name: "Notifications" }),
    ).toBeInTheDocument();
    expect(within(sheet).getByText("2 unread")).toBeInTheDocument();
    expect(bell.onOpen).toHaveBeenCalledTimes(1);
  });

  it("says when it closes, so the rows needn't stay live", async () => {
    const bell = live();
    const { user } = await openSheet(bell);
    expect(bell.onClose).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");

    expect(bell.onClose).toHaveBeenCalledTimes(1);
  });

  it("shows each row's time as of when the rows loaded", async () => {
    const { sheet } = await openSheet(
      live({
        notifications: [aNotification()],
        // Loaded 10 minutes after the Notification (at 11:55).
        loadedAt: new Date("2026-12-07T12:05:00.000Z").getTime(),
      }),
    );

    expect(
      within(sheet).getByRole("link", { name: /Acme Ltd/ }),
    ).toHaveTextContent("Account · 10 minutes ago");
    expect(within(sheet).getByText("10 minutes ago")).toHaveAttribute(
      "title",
      expect.stringMatching(/^7 Dec 2026, \d\d:\d\d$/),
    );
  });

  it("says you're all caught up with nothing unread, and can't mark all read", async () => {
    const { sheet } = await openSheet(
      live({ notifications: [aNotification({ read: true })] }),
    );

    expect(within(sheet).getByText("You're all caught up")).toBeInTheDocument();
    expect(
      within(sheet).getByRole("button", { name: "Mark all read" }),
    ).toBeDisabled();
  });

  it("marks all read", async () => {
    const bell = live({ unread: 1, notifications: [aNotification()] });
    const { user, sheet } = await openSheet(bell);

    await user.click(
      within(sheet).getByRole("button", { name: "Mark all read" }),
    );

    expect(bell.onMarkAllRead).toHaveBeenCalledTimes(1);
  });

  it("splits the Notifications into New (unread) and Earlier (read)", async () => {
    const { sheet } = await openSheet(
      live({
        unread: 1,
        notifications: [
          aNotification({ id: "n2", body: "Bob Okafor archived Acme Ltd." }),
          aNotification({
            id: "n1",
            body: "Bob Okafor added you as a Worker.",
            subject: "Ada Lovelace",
            app: "worker",
            read: true,
          }),
        ],
      }),
    );

    const newOnes = within(sheet).getByRole("region", { name: "New" });
    const earlier = within(sheet).getByRole("region", { name: "Earlier" });
    expect(
      within(newOnes).getByRole("link", { name: /archived Acme Ltd/ }),
    ).toBeInTheDocument();
    expect(
      within(earlier).getByRole("link", { name: /added you as a Worker/ }),
    ).toBeInTheDocument();
  });

  it("leaves out a group with nothing in it", async () => {
    const { sheet } = await openSheet(
      live({ unread: 1, notifications: [aNotification()] }),
    );

    expect(within(sheet).getByRole("region", { name: "New" })).toBeVisible();
    expect(
      within(sheet).queryByRole("region", { name: "Earlier" }),
    ).not.toBeInTheDocument();
  });

  it("shows each Notification's subject, sentence, App and time, linking to its Shell URL", async () => {
    const { sheet } = await openSheet(
      live({ unread: 1, notifications: [aNotification()] }),
    );

    const row = within(sheet).getByRole("link", { name: /Plan and Seats/ });
    expect(row).toHaveAttribute("href", "/account/accounts/1/changes");
    expect(row).toHaveTextContent("Acme Ltd");
    expect(row).toHaveTextContent("Bob Okafor changed Plan and Seats.");
    expect(row).toHaveTextContent("Account · 5 minutes ago");
  });

  it("opens a row in the target it's given", async () => {
    const { sheet } = await openSheet(
      live({
        unread: 1,
        notifications: [
          aNotification({
            link: {
              href: "https://poc.example/account/accounts/1/changes",
              target: "_top",
            },
          }),
        ],
      }),
    );

    expect(within(sheet).getByRole("link", { name: /Plan/ })).toHaveAttribute(
      "target",
      "_top",
    );
  });

  it("can't open a row without a Shell URL", async () => {
    const bell = live({
      unread: 1,
      notifications: [aNotification({ link: undefined })],
    });
    const { user, sheet } = await openSheet(bell);

    const row = within(sheet).getByRole("link", { name: /Plan/ });
    expect(row).toHaveAttribute("aria-disabled", "true");
    expect(row).not.toHaveAttribute("href");
    await user.click(row);
    expect(bell.onChoose).not.toHaveBeenCalled();
  });

  it("shows at most the latest 10", async () => {
    const notifications = Array.from({ length: 12 }, (_, i) =>
      aNotification({ id: `n${i}`, body: `Sentence ${i}.` }),
    );
    const { sheet } = await openSheet(live({ unread: 12, notifications }));

    expect(
      within(sheet).getAllByRole("link", { name: /Sentence/ }),
    ).toHaveLength(10);
  });

  it("says what appears here when there's nothing", async () => {
    const { sheet } = await openSheet(live({ notifications: [] }));

    expect(
      within(sheet).getByText(
        "Nothing yet. Changes to what you own appear here.",
      ),
    ).toBeInTheDocument();
  });

  it("shows neither the list nor the empty state while it loads", async () => {
    const { sheet } = await openSheet(live({ notifications: undefined }));

    expect(within(sheet).queryByText(/Nothing yet/)).not.toBeInTheDocument();
    expect(within(sheet).getByRole("status")).toHaveTextContent("Loading");
  });

  it("chooses a row on a plain click and closes", async () => {
    const notification = aNotification();
    const bell = live({ unread: 1, notifications: [notification] });
    const { user, sheet } = await openSheet(bell);

    await user.click(within(sheet).getByRole("link", { name: /Plan/ }));

    expect(bell.onChoose).toHaveBeenCalledWith(
      notification,
      expect.objectContaining({ type: "click" }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("chooses a row on a modified click and stays open", async () => {
    const notification = aNotification();
    const bell = live({ unread: 1, notifications: [notification] });
    const { user, sheet } = await openSheet(bell);
    // jsdom would follow the link into a "new tab": stop it there.
    sheet.addEventListener("click", (event) => event.preventDefault());

    await user.keyboard("{Control>}");
    await user.click(within(sheet).getByRole("link", { name: /Plan/ }));
    await user.keyboard("{/Control}");

    expect(bell.onChoose).toHaveBeenCalledWith(
      notification,
      expect.objectContaining({ ctrlKey: true }),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("chooses a row on a middle click", async () => {
    const notification = aNotification();
    const bell = live({ unread: 1, notifications: [notification] });
    const { user, sheet } = await openSheet(bell);

    await user.pointer({
      keys: "[MouseMiddle]",
      target: within(sheet).getByRole("link", { name: /Plan/ }),
    });

    expect(bell.onChoose).toHaveBeenCalledWith(
      notification,
      expect.objectContaining({ button: 1 }),
    );
  });

  it("links to the Inbox, and closes on a plain click", async () => {
    const bell = live({ inbox: { href: "/inbox" } });
    const { user, sheet } = await openSheet(bell);

    const viewAll = within(sheet).getByRole("link", {
      name: "View all in Inbox",
    });
    expect(viewAll).toHaveAttribute("href", "/inbox");
    await user.click(viewAll);

    expect(bell.onViewAll).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

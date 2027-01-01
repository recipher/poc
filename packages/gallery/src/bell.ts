import type { LiveBell } from "@poc/chrome/components/notification-bell";

function nothing() {}

/** A bell whose buttons do nothing, loaded at the time the pictures’ clock shows. */
export function liveBell(shows: Partial<LiveBell> = {}): LiveBell {
  return {
    unread: 0,
    connected: true,
    notifications: [],
    loadedAt: Date.parse("2027-03-15T10:00:00Z"),
    inbox: { href: "#inbox" },
    onOpen: nothing,
    onClose: nothing,
    onMarkAllRead: nothing,
    onChoose: nothing,
    onViewAll: nothing,
    ...shows,
  };
}

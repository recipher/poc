import { NotificationBell } from "@poc/chrome/components/notification-bell";

function nothing() {}

function bell(unread: number) {
  return {
    unread,
    connected: true,
    notifications: [],
    loadedAt: Date.parse("2027-03-15T10:00:00Z"),
    inbox: { href: "#inbox" },
    onOpen: nothing,
    onClose: nothing,
    onMarkAllRead: nothing,
    onChoose: nothing,
    onViewAll: nothing,
  };
}

/** No Notifications to read, then one digit, two, and as many as it counts. */
export function Counts() {
  return (
    <div className="flex items-center gap-6">
      <NotificationBell bell={bell(0)} />
      <NotificationBell bell={bell(3)} />
      <NotificationBell bell={bell(42)} />
      <NotificationBell bell={bell(120)} />
    </div>
  );
}

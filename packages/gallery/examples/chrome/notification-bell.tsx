import { NotificationBell } from "@poc/chrome/components/notification-bell";
import type { BellNotification } from "@poc/chrome/components/notification-bell";
import { liveBell } from "../../src/bell.ts";
import { Opened } from "../../src/opened.tsx";

const notifications: BellNotification[] = [
  {
    id: "1",
    subject: "Kenji Tanaka changed",
    body: "Aisha Khan edited his address.",
    app: "worker",
    read: false,
    createdAt: "2027-03-15T09:55:00Z",
    link: { href: "#kenji" },
  },
  {
    id: "2",
    subject: "A subject that’s too long to fit on one line of the sheet",
    body: "Tom Reed uploaded the March contracts, and two need a signature before the end of the week.",
    app: "files",
    read: false,
    createdAt: "2027-03-15T07:00:00Z",
    link: { href: "#contracts" },
  },
  {
    id: "3",
    subject: "Time off approved",
    body: "From 15 to 22 March.",
    app: "time",
    read: true,
    createdAt: "2027-03-12T14:30:00Z",
    link: { href: "#time-off" },
  },
  {
    id: "4",
    subject: "From an App it doesn’t know",
    body: "It leads nowhere.",
    app: "expenses",
    read: true,
    createdAt: "2027-03-01T09:00:00Z",
  },
];

/** No Notifications to read, then one digit, two, and as many as it counts. */
export function Counts() {
  return (
    <div className="flex items-center gap-6">
      <NotificationBell bell={liveBell()} />
      <NotificationBell bell={liveBell({ unread: 3 })} />
      <NotificationBell bell={liveBell({ unread: 42 })} />
      <NotificationBell bell={liveBell({ unread: 120 })} />
    </div>
  );
}

/** As an App in Isolation shows it. */
export function Inert() {
  return <NotificationBell />;
}

export function Open() {
  return (
    <Opened>
      <NotificationBell bell={liveBell({ unread: 2, notifications })} />
    </Opened>
  );
}

export function OpenWithNone() {
  return (
    <Opened>
      <NotificationBell bell={liveBell()} />
    </Opened>
  );
}

export function OpenAndLoading() {
  return (
    <Opened>
      <NotificationBell
        bell={liveBell({ unread: 2, notifications: undefined })}
      />
    </Opened>
  );
}

export function OpenOnAPhone() {
  return (
    <Opened>
      <NotificationBell bell={liveBell({ unread: 2, notifications })} />
    </Opened>
  );
}

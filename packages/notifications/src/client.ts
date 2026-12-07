/**
 * A Notification as our code sees it, whichever vendor keeps it. `app` and
 * `path` are the record's App and its Location in that App, as
 * `InboxSubscriber` sent them: check them before navigating. `done` is put
 * away, out of the Inbox; a done Notification is always read.
 */
export type Notification = {
  id: string;
  subject: string;
  body: string;
  app: string;
  path: string;
  read: boolean;
  done: boolean;
  /** ISO 8601. */
  createdAt: string;
};

/** How many Notifications the bell's sheet shows. */
export const latestCount = 10;

/**
 * One User's Notifications, open in the browser. Every call rejects on
 * failure. `close` drops it, live connection and all.
 */
export interface NotificationsClient {
  /** How many Notifications are unread. */
  unreadCount(): Promise<number>;
  /** The latest (`latestCount`) Notifications that aren't done, newest first. */
  latest(): Promise<Notification[]>;
  markRead(id: string): Promise<void>;
  /** Marks every Notification read, or every one from `app`. */
  markAllRead(app?: string): Promise<void>;
  /** Calls `listener` with the unread count whenever it changes. Returns a function that stops it. */
  onUnreadCount(listener: (count: number) => void): () => void;
  /** Whether the live connection is open, so changes arrive as they happen. */
  connected(): boolean;
  /** Calls `listener` whenever `connected()` changes. Returns a function that stops it. */
  onConnected(listener: (connected: boolean) => void): () => void;
  close(): void;
}

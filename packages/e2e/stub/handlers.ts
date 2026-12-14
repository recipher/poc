// The Apps that receive Events, and where each one's subscriber handler is,
// for the stub's forked subscribers (`subscriber.ts`) and for the root test
// that checks plain Node can load each (`scripts/node-loads.test.ts`).

export const receivers = [
  "worker",
  "account",
  "home",
  "inbox",
  "service",
  "access",
  "settings",
] as const;
export type Receiver = (typeof receivers)[number];

export function isReceiver(app: unknown): app is Receiver {
  return receivers.includes(app as Receiver);
}

/** The few handlers not at `packages/<app>/db/subscriber.ts`. */
const handlers: Partial<Record<Receiver, string>> = {
  inbox: "../../inbox/subscriber/handler.ts",
  access: "../../access/subscriber.ts",
};

/**
 * `app`'s real subscriber handler, which its `<App>Subscriber` Lambda runs.
 * Imported by URL, so e2e's typecheck doesn't take in the App's code.
 */
export function handlerUrl(app: Receiver): URL {
  return new URL(
    handlers[app] ?? `../../${app}/db/subscriber.ts`,
    import.meta.url,
  );
}

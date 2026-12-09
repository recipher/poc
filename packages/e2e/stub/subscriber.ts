// A receiving App's subscriber, as its `<App>Subscriber` Lambda runs it:
// the App's real handler (`packages/<app>/db/subscriber.ts`, the Inbox's
// `packages/inbox/subscriber/handler.ts`, or Access's
// `packages/access/subscriber.ts`), in a process of its own that the stub
// forks, with the App's links (`events.ts`). It takes one EventBridge-shaped
// event at a time from the stub, as one Lambda container does, and logs a
// failure, which drops the Event: the stub never retries.

import { isReceiver, type Delivery } from "./events.ts";

const app = process.argv[2];
if (!isReceiver(app)) throw new Error(`No subscriber for "${app}"`);

/** Each App's handler, imported by path, so e2e's typecheck doesn't take in the App's code. */
const handlers: Record<string, string> = {
  inbox: "../../inbox/subscriber/handler.ts",
  access: "../../access/subscriber.ts",
};
const subscriber = handlers[app] ?? `../../${app}/db/subscriber.ts`;
const { handler } = (await import(subscriber)) as {
  handler: (envelope: Delivery["envelope"]) => Promise<void>;
};

// Goes when the stub does, connections and all.
process.on("disconnect", () => process.exit(0));

let queue = Promise.resolve();

process.on("message", (delivery: Delivery) => {
  queue = queue.then(async () => {
    try {
      await handler(delivery.envelope);
    } catch (error) {
      console.error(
        `${app}'s subscriber failed on "${delivery.envelope["detail-type"]}" (${delivery.envelope.id}), dropped:`,
        error,
      );
    }
  });
});

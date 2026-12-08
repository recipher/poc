import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FixtureDatabase } from "../../test/fixture.ts";
import type { AccountEvent, EmailChangedEvent, Event } from "../index.ts";
import {
  addToOutbox,
  drainAfterWrite,
  drainOutbox,
  memoryPublisher,
  PublishError,
  type Publisher,
} from "./index.ts";

const db = await testDb<FixtureDatabase>();

const by = { id: "auth0|alice", name: "Alice Admin", email: "alice@x.test" };

function accountEvent(name: string): AccountEvent {
  return {
    source: "poc.account",
    detailType: "Account changed",
    detail: {
      id: newId(),
      by,
      account: {
        id: "01KH00000000000000000000A1",
        name,
        owner: "Priya Shah",
        country: "GB",
        plan: "Team",
        status: "Active",
        customerSince: "2021-03-14",
        seats: 3,
        archived: false,
        version: 2,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
      },
    },
  };
}

/** Adds `count` Events, each in its own committed write, oldest first. */
async function addEvents(count: number, prefix = "Acme"): Promise<Event[]> {
  const events = Array.from({ length: count }, (_, index) =>
    accountEvent(`${prefix} ${index}`),
  );
  for (const event of events) {
    await db.transaction().execute((trx) => addToOutbox(trx, event));
  }
  return events;
}

const pending = () =>
  db.selectFrom("outbox").select("id").orderBy("id").execute();

afterEach(async () => {
  // Leaves the next test an empty outbox, whatever this one left behind.
  await drainOutbox(db, memoryPublisher());
  vi.restoreAllMocks();
});

describe("the outbox", () => {
  it("publishes what a write added once it's drained, and empties", async () => {
    const [event] = await addEvents(1);
    const publisher = memoryPublisher();

    await drainOutbox(db, publisher);

    expect(publisher.published).toEqual([event]);
    expect(await pending()).toEqual([]);
  });

  it("holds nothing from a write that rolls back", async () => {
    await expect(
      db.transaction().execute(async (trx) => {
        await addToOutbox(trx, accountEvent("Rolled back"));
        throw new Error("the write failed");
      }),
    ).rejects.toThrow("the write failed");

    const publisher = memoryPublisher();
    await drainOutbox(db, publisher);
    expect(publisher.published).toEqual([]);
  });

  it("publishes oldest first, in batches of 10", async () => {
    const events = await addEvents(23);
    const publisher = memoryPublisher();

    await drainOutbox(db, publisher);

    expect(publisher.batches.map((batch) => batch.length)).toEqual([10, 10, 3]);
    expect(publisher.published).toEqual(events);
    expect(await pending()).toEqual([]);
  });

  it("keeps only the Events the publisher refused, and says so", async () => {
    const events = await addEvents(4);
    const refused = [events[1], events[3]].map((event) => event.detail.id);
    const publisher = memoryPublisher({
      refuses: (event) => refused.includes(event.detail.id),
    });

    await expect(drainOutbox(db, publisher)).rejects.toBeInstanceOf(
      PublishError,
    );

    expect(publisher.published).toEqual([events[0], events[2]]);
    expect(await pending()).toEqual(refused.map((id) => ({ id })));
  });

  it("keeps every Event when the publisher fails outright", async () => {
    const events = await addEvents(2);
    const publisher = memoryPublisher({ throws: new Error("no network") });

    await expect(drainOutbox(db, publisher)).rejects.toThrow("no network");

    expect(await pending()).toEqual(
      events.map((event) => ({ id: event.detail.id })),
    );
  });

  it("lets a second drain publish other Events while the first is publishing", async () => {
    const events = await addEvents(15);
    const held = heldPublisher();
    const first = drainOutbox(db, held);
    await held.publishing;

    const second = memoryPublisher();
    await drainOutbox(db, second);
    held.release();
    await first;

    expect(held.published).toEqual(events.slice(0, 10));
    expect(second.published).toEqual(events.slice(10));
    expect(await pending()).toEqual([]);
  });

  it("carries Events that aren't about a record, such as Settings' Email changed", async () => {
    const event: EmailChangedEvent = {
      source: "poc.settings",
      detailType: "Email changed",
      detail: {
        id: newId(),
        userId: "auth0|alice",
        from: "alice@x.test",
        to: "alice@y.test",
        at: "2026-12-08T10:00:00.000Z",
      },
    };
    await db.transaction().execute((trx) => addToOutbox(trx, event));
    const publisher = memoryPublisher<EmailChangedEvent>();

    await drainOutbox(db, publisher);

    expect(publisher.published).toEqual([event]);
    expect(await pending()).toEqual([]);
  });
});

describe("draining after a write", () => {
  it("publishes the outbox", async () => {
    const [event] = await addEvents(1);
    const publisher = memoryPublisher();

    await drainAfterWrite(db, publisher);

    expect(publisher.published).toEqual([event]);
  });

  it("logs a failed drain instead of throwing, leaving the outbox", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const [event] = await addEvents(1);

    await drainAfterWrite(db, memoryPublisher({ throws: new Error("down") }));

    expect(error).toHaveBeenCalledOnce();
    expect(await pending()).toEqual([{ id: event.detail.id }]);
  });

  it("stops waiting for a slow drain, and logs it", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await addEvents(1);
    const slow: Publisher = {
      publish: () => new Promise((resolve) => setTimeout(resolve, 500)),
    };

    const started = Date.now();
    await drainAfterWrite(db, slow, { timeoutMs: 50 });

    expect(Date.now() - started).toBeLessThan(400);
    expect(error).toHaveBeenCalledOnce();
    // Lets the slow drain finish before the file's connections close.
    await new Promise((resolve) => setTimeout(resolve, 600));
  });

  it("leaves what a timed-out drain took for the next drain", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const [event] = await addEvents(1);
    const stuck: Publisher = { publish: () => new Promise(() => {}) };

    await drainAfterWrite(db, stuck, { timeoutMs: 50 });

    const next = memoryPublisher();
    await drainOutbox(db, next);
    expect(next.published).toEqual([event]);
    expect(await pending()).toEqual([]);
  });
});

/**
 * A publisher whose first `publish` waits for `release()`, so another drain
 * can run meanwhile. `publishing` resolves once it's waiting.
 */
function heldPublisher() {
  const publisher = memoryPublisher();
  let started!: () => void;
  let release!: () => void;
  const publishing = new Promise<void>((resolve) => (started = resolve));
  const released = new Promise<void>((resolve) => (release = resolve));
  return {
    published: publisher.published,
    publishing,
    release,
    async publish(events: Event[]) {
      started();
      await released;
      await publisher.publish(events);
    },
  };
}

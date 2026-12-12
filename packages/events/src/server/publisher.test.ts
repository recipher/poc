import { describe, expect, it } from "vitest";

import type { SessionEndedEvent } from "../index.ts";
import {
  memoryPublisher,
  publishInBatches,
  PublishError,
} from "./publisher.ts";

const events = (count: number): SessionEndedEvent[] =>
  Array.from({ length: count }, (_, n) => ({
    source: "poc.shell",
    detailType: "Session ended",
    detail: { id: `event-${n}`, sid: `sid-${n}`, at: "2026-12-20T11:00:00Z" },
  }));

describe("publishing in batches", () => {
  it("puts at most 10 on the Bus at a time, as PutEvents takes, in order", async () => {
    const bus = memoryPublisher<SessionEndedEvent>();

    await publishInBatches(bus, events(23));

    expect(bus.batches.map((batch) => batch.length)).toEqual([10, 10, 3]);
    expect(bus.published.map(({ detail }) => detail.id)).toEqual(
      events(23).map(({ detail }) => detail.id),
    );
  });

  it("goes on past refused batches, then throws a PublishError naming every refused Event", async () => {
    const bus = memoryPublisher<SessionEndedEvent>({
      refuses: ({ detail }) => ["event-2", "event-14"].includes(detail.id),
    });

    const publishing = publishInBatches(bus, events(23));

    await expect(publishing).rejects.toThrow(PublishError);
    await expect(publishing).rejects.toMatchObject({
      refused: ["event-2", "event-14"],
    });
    expect(bus.batches).toHaveLength(3);
    expect(bus.published).toHaveLength(21);
  });

  it("stops at once on any other error", async () => {
    const bus = memoryPublisher<SessionEndedEvent>({
      throws: new Error("no Bus"),
    });

    await expect(publishInBatches(bus, events(23))).rejects.toThrow("no Bus");

    expect(bus.batches).toHaveLength(1);
  });
});

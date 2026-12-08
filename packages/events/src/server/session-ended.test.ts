import { afterEach, describe, expect, it, vi } from "vitest";

import { type SessionEndedEvent, sessionEndedDetail } from "../index.ts";
import { memoryPublisher } from "./publisher.ts";
import { announceSessionEnded } from "./session-ended.ts";

const at = new Date("2026-12-20T11:00:00.000Z");

afterEach(() => {
  vi.restoreAllMocks();
});

describe("announcing a Session ended", () => {
  it("puts one Session ended on the Bus, under the Shell's source, for the sid, at the server's time", async () => {
    const publisher = memoryPublisher<SessionEndedEvent>();

    await announceSessionEnded(publisher, { now: () => at })("sid-7");

    expect(publisher.batches).toHaveLength(1);
    const [event] = publisher.published;
    expect(event).toMatchObject({
      source: "poc.shell",
      detailType: "Session ended",
      detail: { sid: "sid-7", at: "2026-12-20T11:00:00.000Z" },
    });
    expect(sessionEndedDetail.parse(event!.detail)).toEqual(event!.detail);
  });

  it("gives each its own id, so a receiver can tell a duplicate", async () => {
    const publisher = memoryPublisher<SessionEndedEvent>();
    const announce = announceSessionEnded(publisher);

    await announce("sid-7");
    await announce("sid-7");

    const [first, second] = publisher.published;
    expect(first!.detail.id).not.toBe(second!.detail.id);
  });

  it("is best-effort: a Bus that fails or refuses is only logged", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = memoryPublisher<SessionEndedEvent>({
      throws: new Error("Bus unreachable"),
    });
    const refusing = memoryPublisher<SessionEndedEvent>({
      refuses: () => true,
    });

    await expect(announceSessionEnded(failing)("sid-7")).resolves.toBe(
      undefined,
    );
    await expect(announceSessionEnded(refusing)("sid-7")).resolves.toBe(
      undefined,
    );
    expect(error).toHaveBeenCalledTimes(2);
  });
});

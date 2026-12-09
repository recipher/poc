import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeWriter } from "../testing.ts";
import {
  FgaWriteFailed,
  fgaWriter,
  tupleWriter,
  writeTimeoutMs,
  type WriteClient,
} from "./writer.ts";

const tuple = (n: number) => ({
  user: `user:u${n}@x.test`,
  relation: "owner",
  object: `worker:${n}`,
});

/** A client that records each request, answering with `answer`. */
function scripted(answer: () => Promise<unknown> = async () => ({})) {
  const requests: Parameters<WriteClient["write"]>[] = [];
  const client: WriteClient = {
    write: (...args) => {
      requests.push(args);
      return answer();
    },
  };
  return { client, requests };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("tupleWriter", () => {
  it("writes and deletes in one request, ignoring duplicates and missing tuples", async () => {
    const { client, requests } = scripted();

    await tupleWriter(client).write({
      writes: [tuple(1)],
      deletes: [tuple(2)],
    });

    expect(requests).toEqual([
      [
        { writes: [tuple(1)], deletes: [tuple(2)] },
        {
          conflict: { onDuplicateWrites: "ignore", onMissingDeletes: "ignore" },
        },
      ],
    ]);
  });

  it("sends nothing when there's nothing to change", async () => {
    const { client, requests } = scripted();

    await tupleWriter(client).write({ writes: [], deletes: [] });

    expect(requests).toEqual([]);
  });

  it("sends a tuple once, however often it's given", async () => {
    const { client, requests } = scripted();

    await tupleWriter(client).write({
      writes: [tuple(1), tuple(1)],
      deletes: [tuple(2), tuple(2)],
    });

    expect(requests[0]![0]).toEqual({
      writes: [tuple(1)],
      deletes: [tuple(2)],
    });
  });

  it("goes 40 tuples a request", async () => {
    const { client, requests } = scripted();
    const writes = Array.from({ length: 50 }, (_, i) => tuple(i));
    const deletes = Array.from({ length: 10 }, (_, i) => tuple(100 + i));

    await tupleWriter(client).write({ writes, deletes });

    expect(requests.map(([body]) => body)).toEqual([
      { writes: writes.slice(0, 40), deletes: [] },
      { writes: writes.slice(40), deletes },
    ]);
  });

  it("throws FgaWriteFailed, without the SDK's error, when a request fails", async () => {
    const { client } = scripted(async () => {
      throw Object.assign(new Error("user:secret@x.test"), { statusCode: 500 });
    });

    const failure = await tupleWriter(client)
      .write({ writes: [tuple(1)], deletes: [] })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(FgaWriteFailed);
    expect((failure as Error).message).not.toContain("secret");
    expect((failure as Error).cause).toBeUndefined();
  });

  it("throws FgaWriteFailed when a request takes too long", async () => {
    vi.useFakeTimers();
    const { client } = scripted(() => new Promise(() => {}));

    const writing = tupleWriter(client)
      .write({ writes: [tuple(1)], deletes: [] })
      .catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(writeTimeoutMs);

    expect(await writing).toBeInstanceOf(FgaWriteFailed);
  });
});

describe("fgaWriter", () => {
  it("takes every write quietly on a stage without the FgaWriter link, so drains don't pile up", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const writer = fgaWriter(() => undefined);

    await expect(
      writer.write({ writes: [tuple(1)], deletes: [tuple(2)] }),
    ).resolves.toBeUndefined();
    await expect(
      writer.write({ writes: [tuple(3)], deletes: [] }),
    ).resolves.toBeUndefined();
    expect(log).not.toHaveBeenCalled();
  });
});

describe("fakeWriter", () => {
  it("records the tuples written and deleted", async () => {
    const fake = fakeWriter();

    await fake.write({ writes: [tuple(1)], deletes: [tuple(2)] });
    await fake.write({ writes: [tuple(3)], deletes: [] });

    expect(fake.written).toEqual([tuple(1), tuple(3)]);
    expect(fake.deleted).toEqual([tuple(2)]);
  });

  it("fails every write while it's failing, recording nothing", async () => {
    const fake = fakeWriter({ failing: true });

    await expect(
      fake.write({ writes: [tuple(1)], deletes: [] }),
    ).rejects.toBeInstanceOf(FgaWriteFailed);
    fake.failing = false;
    await fake.write({ writes: [tuple(2)], deletes: [] });

    expect(fake.written).toEqual([tuple(2)]);
  });

  it("forgets what it recorded on clear", async () => {
    const fake = fakeWriter();
    await fake.write({ writes: [tuple(1)], deletes: [tuple(2)] });

    fake.clear();

    expect(fake.written).toEqual([]);
    expect(fake.deleted).toEqual([]);
  });
});

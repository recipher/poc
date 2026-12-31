// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher, type MemoryPublisher } from "@poc/events/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server.ts";
import { addSchedulablePayGroup } from "../test/schedules.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const send = vi.hoisted(() => vi.fn());

vi.mock("sst", () => ({
  Resource: { EntitiesBulkGeneration: { name: "poc-test-bulk-generation" } },
}));
vi.mock("./db.server.ts", () => ({ entitiesDb: () => db }));
vi.mock("./publisher.server.ts", () => ({
  publisher: memoryPublisher<EntitiesEvent>(),
}));
vi.mock("@aws-sdk/client-lambda", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  LambdaClient: class {
    send = send;
  },
}));

const { launchBulkGeneration } =
  await import("./launch-bulk-generation.server.ts");
const { published } = (await import("./publisher.server.ts"))
  .publisher as MemoryPublisher<EntitiesEvent>;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  send.mockReset();
});

async function start() {
  const data = createEntitiesData(
    db,
    { id: `auth0|${newId()}`, name: "Alice", email: "alice@example.com" },
    memoryPublisher(),
    undefined,
    { launchBulkGeneration },
  );
  const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");
  const started = await data.startBulkGeneration(
    {
      kind: "pay-group",
      payGroupId,
    },
    "all",
  );
  if (!started.ok) throw new Error(started.failure);
  const { id } = started.value;
  return { id, state: async () => (await data.findBulkGeneration(id))?.state };
}

describe("launching a Bulk generation", () => {
  it("runs it in the server process in Isolation, invoking nothing", async () => {
    vi.stubEnv("POC_ISOLATED", "1");

    const { state } = await start();

    await expect.poll(state).toBe("finished");
    expect(send).not.toHaveBeenCalled();
  });

  it("publishes that it ended as soon as it does, in Isolation", async () => {
    vi.stubEnv("POC_ISOLATED", "1");

    const { id } = await start();

    await expect
      .poll(() => published)
      .toContainEqual(
        expect.objectContaining({
          detailType: "Bulk generation ended",
          detail: expect.objectContaining({
            bulkGenerationId: id,
            outcome: "finished",
          }),
        }),
      );
  });

  it("otherwise invokes its Lambda, without waiting, with its id and launch", async () => {
    vi.stubEnv("POC_ISOLATED", "");

    const { id, state } = await start();

    expect(send.mock.calls.map(([{ input }]) => input)).toEqual([
      {
        FunctionName: "poc-test-bulk-generation",
        InvocationType: "Event",
        Payload: JSON.stringify({ id, launch: 1 }),
      },
    ]);
    expect(await state()).toBe("running");
  });

  it("marks it stopped when the Lambda can't be invoked", async () => {
    vi.stubEnv("POC_ISOLATED", "");
    vi.spyOn(console, "error").mockReturnValue();
    send.mockRejectedValue(new Error("Throttled"));

    const { state } = await start();

    expect(await state()).toBe("stopped");
  });
});

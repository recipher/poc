// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import { expect, it } from "vitest";

import { createTimeOffData } from "../data/time-off.server.ts";
import { leaveYearFixtures } from "../test/leave-year-fixtures.ts";
import { contextOf } from "../test/render.tsx";
import { requestsToDecideOf } from "./requests-to-decide.server.ts";
import { readWorkerYear } from "./worker-year.server.ts";

const { db, alice, policies, time, counts, counted, hired, asks } =
  await leaveYearFixtures();
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const today = "2026-06-15";

it("goes by the Policy the page has read, its cards too, though it changes meanwhile", async () => {
  const typeId = await counted();
  const worker = await hired("2020-01-06");
  await asks(worker, typeId, "2026-07-06", "2026-07-07");
  const found = (await timeOff.workerPolicy(worker.id))!;
  await counts(typeId, { allowance: 30 }, today);

  const read = (await readWorkerYear(
    { time, timeOff, policies },
    found,
    2026,
    today,
  ))!;
  const [request] = await requestsToDecideOf(
    contextOf(time, { policies, timeOff, today }),
    { ...read, leaveYears: found.leaveYears },
  );

  const its = read.view.balances.find(({ year }) => year === 2026)!;
  expect([its.entitlement.days, its.left]).toEqual([25, 23]);
  expect(request!.approving.left).toEqual(["Left: 25 days → 23 days"]);
});

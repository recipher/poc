// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";

import { doesNotCount, type TypeSettings } from "../lib/policies.ts";
import { countQueries } from "../test/count-queries.ts";
import { toolFixtures, type Worker } from "../test/tool-fixtures.ts";
import {
  openSinceOf,
  readArrivalDays,
  readOccasionDays,
  readStandingDays,
} from "./standing-time-off.server.ts";

// Workers' counted days read together, on Monday 15 June 2026: as each
// alone, in no more queries for many. Every Worker is in Tonga, Monday to
// Friday, with no Holidays held.

const team = await toolFixtures();
const { db, approver } = team;
const today = "2026-06-15";

const workers: Worker[] = [];
let resting: Worker;
let cutShort: Worker;
let written: Worker;
let injured: Worker;
let parent: Worker;

beforeAll(async () => {
  const { annual, maternity, sickness } = await team.offerTypes();
  const injury = await team.offered("Injury", "absence", {
    approval: false,
    backdating: "unlimited",
    counting: {
      per: "occasion",
      unit: "calendarDays",
      proRate: false,
      gives: { allowance: null, deadline: null, mostBlocks: null },
    },
  } satisfies TypeSettings);
  await team.offered("Unpaid leave", "leave", {
    approval: true,
    backdating: "unlimited",
    counting: doesNotCount,
  });
  [resting, cutShort, written, injured, parent] = [
    await team.aWorker(),
    await team.aWorker(),
    await team.aWorker(),
    await team.aWorker(),
    await team.aWorker(),
  ];
  workers.push(resting, cutShort, written, injured, parent);

  const opens = async (
    worker: Worker,
    typeId: string,
    firstDay: string,
    more: { newOccasion?: { date: string } } = {},
  ) => {
    const added = await approver.addOpenAbsence(
      {
        workerId: worker.id,
        typeId,
        firstDay,
        startsAfternoon: false,
        ...more,
      },
      firstDay,
    );
    if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  };
  // Runs into two days of Annual leave.
  await team.added(
    resting,
    { typeId: annual.id, firstDay: "2026-06-04", lastDay: "2026-06-05" },
    "2026-05-01",
  );
  await opens(resting, sickness.id, "2026-06-01");
  // Leaves on Wednesday 10 June.
  await opens(cutShort, sickness.id, "2025-12-29");
  await team.owner
    .updateTable("workerCopies")
    .set({ leavingDate: "2026-06-10" })
    .where("id", "=", cutShort.id)
    .execute();
  // Written up to today already.
  await opens(written, sickness.id, "2026-06-15");
  await opens(injured, injury.id, "2026-06-08", {
    newOccasion: { date: "2026-06-07" },
  });
  await team.added(
    parent,
    {
      typeId: maternity.id,
      firstDay: "2026-06-01",
      lastDay: "2026-06-14",
      newArrival: { kind: "birth", children: 1, expectedDate: "2026-06-10" },
    },
    "2026-05-01",
  );
});

const spanOf = ({ id }: Worker) => ({
  workerId: id,
  from: "2026-06-01",
  to: "2026-06-30",
});

describe("Workers' counted days, read together", () => {
  it("counts each one's Open Absence up to today, or their Leaving date, less what it runs into", async () => {
    const open = await openSinceOf(
      db,
      workers.map(({ id }) => id),
      today,
    );

    expect([...open.keys()].sort()).toEqual(
      [resting, cutShort, written, injured].map(({ id }) => id).sort(),
    );
    const first = open.get(resting.id)!;
    expect(first.days.map(({ date }) => date)).not.toContain("2026-06-04");
    expect(first.days.at(-1)!.date).toBe(today);
    expect(first.runsInto).toMatchObject([{ firstDay: "2026-06-04" }]);
    expect(open.get(cutShort.id)!.days.at(-1)!.date).toBe("2026-06-10");
    expect(open.get(written.id)!.days).toEqual([]);
    for (const { id } of workers) {
      const alone = await openSinceOf(db, [id], today);
      expect(open.get(id)).toEqual(alone.get(id));
    }
  });

  it.each([
    ["Standing days", readStandingDays, () => resting],
    ["Arrival days", readArrivalDays, () => parent],
    ["Occasion days", readOccasionDays, () => injured],
  ])("gives each their own %s", async (_, read, someones) => {
    const together = await read(db, workers.map(spanOf), today);

    expect(together.get(someones().id)!.length).toBeGreaterThan(0);
    for (const worker of workers) {
      const alone = await read(db, [spanOf(worker)], today);
      expect(together.get(worker.id)).toEqual(alone.get(worker.id));
    }
  });

  it("takes no more queries for many Workers with Open Absence than for one", async () => {
    const read = (some: readonly Worker[]) =>
      countQueries(db, (on) => readStandingDays(on, some.map(spanOf), today));

    expect((await read([resting, cutShort, injured])).queries).toBe(
      (await read([resting])).queries,
    );
  });
});

// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { expect, it } from "vitest";

import { receive } from "../app/data/receive.server.ts";
import {
  operationsTeamEvent,
  operationsTeamRecord,
} from "../app/test/events.ts";
import { down, up } from "./migrations/2026122825_1469_add_team_kind.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

it("counts every team held as a Payroll team, until it's announced again with its kind", async () => {
  const team = operationsTeamRecord({ kind: "finance", version: 3 });
  await receive(owner, operationsTeamEvent("Operations team added", team));
  const kind = async () =>
    (
      await owner
        .selectFrom("operationsTeamCopies")
        .select("kind")
        .where("id", "=", team.id)
        .executeTakeFirstOrThrow()
    ).kind;
  await down(owner);

  await up(owner);

  expect(await kind()).toBe("payroll");
  await receive(
    owner,
    operationsTeamEvent("Operations team changed", {
      ...team,
      name: "Late, and older",
      version: 2,
    }),
  );
  const { name } = await owner
    .selectFrom("operationsTeamCopies")
    .select("name")
    .where("id", "=", team.id)
    .executeTakeFirstOrThrow();
  expect(name).toBe(team.name);
  await receive(owner, operationsTeamEvent("Operations team announced", team));
  expect(await kind()).toBe("finance");
});

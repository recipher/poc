// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { available } from "../test/checked.ts";
import {
  counterparty,
  filesDataOf,
  memberGrants,
  ownGrants,
  person,
  sent,
  teamId,
} from "../test/data.ts";
import { operationsTeamEvent, operationsTeamRecord } from "../test/events.ts";
import { testStorage } from "../test/storage.ts";
import { receive } from "./receive.server.ts";

const db = await testDb<DB>();
const storage = await testStorage();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const administrator = filesDataOf(db, storage, {
  user: alice,
  grants: administratorGrants(),
});
const uk = filesDataOf(db, storage);
const portugal = filesDataOf(db, storage, {
  grants: memberGrants("Portugal Payroll Team"),
});
const hannah = filesDataOf(db, storage, {
  user: person("Hannah"),
  grants: ownGrants("Hannah Price"),
});

/** From a Worker with no Legal Entity, once it's Available. */
const arrived = () =>
  available(db, storage, {
    as: hannah,
    recipient: { from: counterparty("Hannah Price"), legalEntityId: null },
    title: "My contract",
    message: "Signed",
  });

const ukId = teamId("UK Payroll Team");
const portugalId = teamId("Portugal Payroll Team");

describe("a Transfer that arrives with no Legal Entity", () => {
  it("waits for an Administrator, who can't open it", async () => {
    const { id } = await arrived();

    expect(await uk.readTransfer(id)).toBeUndefined();
    expect(await administrator.readTransfer(id)).toMatchObject({
      operationsTeam: null,
      opens: false,
      message: null,
      downloadable: false,
      teamChoices: expect.arrayContaining([
        { id: ukId, name: "UK Payroll Team" },
      ]) as unknown,
    });
    const { transfers } = await hannah.listOwnTransfers("in");
    expect(transfers[0]).toMatchObject({ id, operationsTeam: null });
  });

  it("is given to a team, then moved to another, each as a Change", async () => {
    const { id } = await arrived();

    expect(await administrator.giveTeam(id, ukId)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await uk.readTransfer(id)).toMatchObject({
      opens: true,
      message: "Signed",
      // Theirs to open, not to move.
      teamChoices: null,
    });

    await administrator.giveTeam(id, portugalId);
    expect(await uk.readTransfer(id)).toBeUndefined();
    const moved = await portugal.readTransfer(id);
    expect(moved).toMatchObject({
      status: "available",
      changes: [
        {
          by: alice,
          givenTo: "Portugal Payroll Team",
          before: { operationsTeamId: ukId },
          after: { operationsTeamId: portugalId },
        },
        { by: alice, givenTo: "UK Payroll Team" },
        { after: { status: "available" } },
        { kind: "added" },
      ],
    });
  });

  it("tells its Counterparty the team's name, not that it moved", async () => {
    const { id } = await arrived();
    await administrator.giveTeam(id, ukId);

    const { transfers } = await hannah.listOwnTransfers("in");

    expect(transfers[0]).toMatchObject({
      id,
      operationsTeam: "UK Payroll Team",
      moves: [{ status: "available" }],
    });
    expect(transfers[0]!.moves).toHaveLength(1);
    expect(JSON.stringify(transfers)).not.toContain(alice.name);
  });

  it("changes nothing when it's given to the team it has", async () => {
    const { id } = await arrived();
    await administrator.giveTeam(id, ukId);
    await administrator.giveTeam(id, ukId);

    expect((await administrator.readTransfer(id))!.changes).toHaveLength(3);
  });

  it("can be given a team while it's Checking, and still ends", async () => {
    const id = await sent(hannah, {
      recipient: { from: counterparty("Hannah Price"), legalEntityId: null },
    });

    expect(await administrator.giveTeam(id, ukId)).toMatchObject({ ok: true });
    expect(await administrator.readTransfer(id)).toMatchObject({
      status: "checking",
      operationsTeam: { name: "UK Payroll Team" },
    });
  });
});

describe("giving a team is refused", () => {
  it("to anyone but an Administrator, its own team's members included", async () => {
    const { id } = await arrived();
    await administrator.giveTeam(id, ukId);

    for (const files of [uk, portugal, hannah]) {
      expect(await files.giveTeam(id, portugalId)).toEqual({
        ok: false,
        failure: "notPermitted",
      });
    }
  });

  it("of one with a Legal Entity, whose team it is", async () => {
    const id = await sent(uk);

    expect(await administrator.giveTeam(id, portugalId)).toEqual({
      ok: false,
      failure: "hasLegalEntity",
    });
    expect((await administrator.readTransfer(id))!.teamChoices).toBeNull();
  });

  it("to an Archived team, or none there is", async () => {
    const { id } = await arrived();
    const scotland = teamId("Scotland Payroll Team");
    await db
      .updateTable("operationsTeamCopies")
      .set({ archived: true })
      .where("id", "=", scotland)
      .execute();

    for (const team of [scotland, "nothing"]) {
      expect(await administrator.giveTeam(id, team)).toEqual({
        ok: false,
        failure: "teamArchived",
      });
    }
    expect(
      (await administrator.readTransfer(id))!.teamChoices!.map(({ id }) => id),
    ).not.toContain(scotland);
  });

  it("to a team of any kind but Payroll, which isn't offered", async () => {
    const { id } = await arrived();
    const team = operationsTeamRecord({ name: "UK HR", kind: "hr" });
    await receive(db, operationsTeamEvent("Operations team added", team));

    expect(await administrator.giveTeam(id, team.id)).toEqual({
      ok: false,
      failure: "notPayrollTeam",
    });
    const { operationsTeam, teamChoices } =
      (await administrator.readTransfer(id))!;
    expect(operationsTeam).toBeNull();
    expect(teamChoices!.map(({ id }) => id)).not.toContain(team.id);
  });

  it("of one there isn't", async () => {
    expect(await administrator.giveTeam("nothing", ukId)).toEqual({
      ok: false,
      failure: "notPermitted",
    });
  });
});

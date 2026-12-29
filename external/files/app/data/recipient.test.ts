// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { Recipient } from "../lib/sending.ts";
import type { CounterpartyType } from "../lib/transfers.ts";
import {
  filesDataOf,
  memberGrants,
  sendRequest,
  sent,
  teamId,
} from "../test/data.ts";
import {
  accountEvent,
  accountRecord,
  legalEntityEvent,
  legalEntityRecord,
  operationsTeamEvent,
  operationsTeamRecord,
  payGroupEvent,
  payGroupRecord,
  payrollProviderEvent,
  payrollProviderRecord,
  workerEvent,
  workerRecord,
} from "../test/events.ts";
import { declared, testStorage } from "../test/storage.ts";
import { receive } from "./receive.server.ts";

const db = await testDb<DB>();
const storage = await testStorage();
const files = filesDataOf(db, storage);
const uk = teamId("UK Payroll Team");

/** A Legal Entity of the UK team's, with its Account, provider and Worker. */
async function company() {
  const account = accountRecord();
  const provider = payrollProviderRecord();
  const legalEntity = legalEntityRecord({
    accountId: account.id,
    operationsTeamId: uk,
    payrollProviderId: provider.id,
  });
  const payGroup = payGroupRecord({ legalEntityId: legalEntity.id });
  const worker = workerRecord({
    accountId: account.id,
    payGroupId: payGroup.id,
  });
  await receive(db, accountEvent("Account added", account));
  await receive(db, payrollProviderEvent("Payroll provider added", provider));
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  await receive(db, payGroupEvent("Pay group added", payGroup));
  await receive(db, workerEvent("Worker added", worker));
  const to = (type: CounterpartyType, { id }: { id: string }): Recipient => ({
    legalEntityId: legalEntity.id,
    counterparty: { type, id },
  });
  return { account, provider, legalEntity, payGroup, worker, to };
}

const archived = { archived: true, version: 2 };

/** Asserts that Send, a link and the review each refuse with `failure`. */
async function refuses(
  recipient: Recipient,
  failure: string,
  asking = files,
): Promise<void> {
  const refusal = { ok: false, failure };
  const [file] = (await sendRequest(files)).files;
  expect(
    await asking.send({
      ...recipient,
      title: "Refused",
      message: "",
      files: [file!],
    }),
  ).toEqual(refusal);
  expect(
    await asking.signUpload({
      ...recipient,
      file: { name: "a.pdf", ...declared("a") },
    }),
  ).toEqual(refusal);
  expect(await asking.review({ ...recipient, fileNames: ["a.pdf"] })).toEqual(
    refusal,
  );
}

describe("whom Send refuses", () => {
  it("is an Archived Counterparty", async () => {
    const { worker, account, to } = await company();
    await receive(
      db,
      workerEvent("Worker archived", { ...worker, ...archived }),
    );
    await receive(
      db,
      accountEvent("Account archived", { ...account, ...archived }),
    );

    await refuses(to("worker", worker), "counterpartyArchived");
    await refuses(to("account", account), "counterpartyArchived");
  });

  it("is anyone, about an Archived Legal Entity", async () => {
    const { worker, legalEntity, to } = await company();
    await receive(
      db,
      legalEntityEvent("Legal Entity archived", {
        ...legalEntity,
        ...archived,
      }),
    );

    await refuses(to("worker", worker), "legalEntityArchived");
    // Nor does an Operations team stand in for it.
    await refuses(
      {
        operationsTeamId: uk,
        counterparty: { type: "worker", id: worker.id },
      },
      "hasLegalEntity",
    );
  });

  it("is one no longer Connected", async () => {
    const { worker, provider, legalEntity, to } = await company();
    await receive(
      db,
      workerEvent("Worker changed", {
        ...worker,
        payGroupId: null,
        version: 2,
      }),
    );
    await receive(
      db,
      legalEntityEvent("Legal Entity changed", {
        ...legalEntity,
        payrollProviderId: payrollProviderRecord().id,
        version: 2,
      }),
    );

    await refuses(to("worker", worker), "notConnected");
    await refuses(to("payroll_provider", provider), "notConnected");
  });

  it("is a Payroll provider with no members", async () => {
    const { provider, to } = await company();
    const nobody = filesDataOf(db, storage, {
      openers: { [`payroll_provider:${provider.id}`]: [] },
    });

    await refuses(to("payroll_provider", provider), "nobodyToOpen", nobody);
    expect(
      await files.review({
        ...to("payroll_provider", provider),
        fileNames: [],
      }),
    ).toMatchObject({ ok: true });
  });

  it("is a Worker, of a payroll input or result", async () => {
    const { worker, account, to } = await company();
    const holding = (recipient: Recipient, kind: "payroll_input" | "payslip") =>
      sendRequest(files, {
        recipient,
        holding: { "a.pdf": "payslip", "b.csv": kind },
      });

    expect(
      await files.send(await holding(to("worker", worker), "payroll_input")),
    ).toEqual({ ok: false, failure: "payrollToWorker" });
    expect(
      await files.send(await holding(to("worker", worker), "payslip")),
    ).toMatchObject({ ok: true });
    expect(
      await files.send(await holding(to("account", account), "payroll_input")),
    ).toMatchObject({ ok: true });
  });
});

describe("sending to someone with no Legal Entity", () => {
  const unconnected = async () => {
    const worker = workerRecord({ accountId: null, payGroupId: null });
    await receive(db, workerEvent("Worker added", worker));
    return {
      worker,
      recipient: {
        operationsTeamId: uk,
        counterparty: { type: "worker", id: worker.id },
      } satisfies Recipient,
    };
  };

  it("is by one of the sender's own teams, which then sees it", async () => {
    const { worker, recipient } = await unconnected();

    expect(await files.listOperationsTeams()).toEqual([
      { id: uk, name: "UK Payroll Team" },
    ]);
    expect(await files.listWithoutLegalEntity()).toContainEqual(
      expect.objectContaining({ id: worker.id, email: worker.email }),
    );
    const id = await sent(files, { recipient });
    expect(await files.readTransfer(id)).toMatchObject({
      legalEntity: null,
      operationsTeam: { id: uk, name: "UK Payroll Team" },
      opens: true,
    });
  });

  it("isn't for anyone outside that team", async () => {
    const { recipient } = await unconnected();
    for (const grants of [
      memberGrants("Portugal Payroll Team"),
      administratorGrants(),
    ]) {
      await refuses(
        recipient,
        "notPermitted",
        filesDataOf(db, storage, { grants }),
      );
    }
    const administrator = filesDataOf(db, storage, {
      grants: administratorGrants(),
    });
    expect(await administrator.listOperationsTeams()).toEqual([]);
    expect(await administrator.listWithoutLegalEntity()).toEqual([]);
  });

  it("is refused once they have one, and for any Payroll provider", async () => {
    const { worker, provider } = await company();
    const byTeam = (type: CounterpartyType, { id }: { id: string }) => ({
      operationsTeamId: uk,
      counterparty: { type, id },
    });

    await refuses(byTeam("worker", worker), "hasLegalEntity");
    await refuses(byTeam("payroll_provider", provider), "notConnected");
  });

  it("is refused for an Archived team, which nobody is offered", async () => {
    const { recipient } = await unconnected();
    const team = operationsTeamRecord({ name: "Old team" });
    await receive(db, operationsTeamEvent("Operations team added", team));
    const theirs = filesDataOf(db, storage, {
      grants: { [`operations_team:${team.id}`]: ["can_exchange_files"] },
    });
    expect(await theirs.listOperationsTeams()).toHaveLength(1);
    await receive(
      db,
      operationsTeamEvent("Operations team archived", { ...team, ...archived }),
    );

    expect(await theirs.listOperationsTeams()).toEqual([]);
    await refuses(
      { ...recipient, operationsTeamId: team.id },
      "teamArchived",
      theirs,
    );
  });

  it("is refused for a team of any kind but Payroll, which nobody is offered", async () => {
    const { worker, recipient } = await unconnected();
    for (const kind of ["hr", "finance", "onboarding", "account"]) {
      const team = operationsTeamRecord({ name: `A ${kind} team`, kind });
      await receive(db, operationsTeamEvent("Operations team added", team));
      const theirs = filesDataOf(db, storage, {
        grants: { [`operations_team:${team.id}`]: ["can_exchange_files"] },
      });

      expect(await theirs.listOperationsTeams()).toEqual([]);
      expect(await theirs.listWithoutLegalEntity()).toEqual([]);
      const byTeam = { ...recipient, operationsTeamId: team.id };
      await refuses(byTeam, "notPayrollTeam", theirs);
      expect(
        await theirs.askForFiles({
          operationsTeamId: team.id,
          counterparty: { type: "worker", id: worker.id },
          title: "Your bank details",
          kinds: ["payroll_input"],
          dueOn: null,
        }),
      ).toEqual({ ok: false, failure: "notPayrollTeam" });
    }
  });

  it("is refused about a Legal Entity whose team isn't a Payroll team", async () => {
    const { legalEntity, worker, to } = await company();
    const team = operationsTeamRecord({ name: "Finance", kind: "finance" });
    await receive(db, operationsTeamEvent("Operations team added", team));
    await receive(
      db,
      legalEntityEvent("Legal Entity changed", {
        ...legalEntity,
        operationsTeamId: team.id,
        version: 2,
      }),
    );
    const theirs = filesDataOf(db, storage, {
      grants: { [`operations_team:${team.id}`]: ["can_exchange_files"] },
    });

    expect(await theirs.listLegalEntities()).toEqual([]);
    await refuses(to("worker", worker), "notPayrollTeam", theirs);
  });

  it.each(["Operations team restored", "Operations team changed"] as const)(
    "is offered an Archived team again on %s",
    async (reopened) => {
      const team = operationsTeamRecord({ name: "Returning team" });
      await receive(
        db,
        operationsTeamEvent("Operations team archived", {
          ...team,
          ...archived,
        }),
      );
      const theirs = filesDataOf(db, storage, {
        grants: { [`operations_team:${team.id}`]: ["can_exchange_files"] },
      });
      expect(await theirs.listOperationsTeams()).toEqual([]);

      await receive(db, operationsTeamEvent(reopened, { ...team, version: 3 }));

      expect(await theirs.listOperationsTeams()).toEqual([
        { id: team.id, name: "Returning team" },
      ]);
    },
  );
});

describe("the review", () => {
  /** What it says of `recipient` and files of these names. */
  const review = async (
    recipient: Recipient,
    fileNames: string[] = [],
    asking = files,
  ) => {
    const answer = await asking.review({ ...recipient, fileNames });
    if (!answer.ok) throw new Error(answer.failure);
    return answer.value;
  };

  it("says who can open it: by name, for who has used Files or is a Worker", async () => {
    const { account, worker, to } = await company();
    await receive(
      db,
      accountEvent("Account changed", {
        ...account,
        ownerEmail: "Dana@acme.example",
        version: 2,
      }),
    );
    await receive(
      db,
      workerEvent("Worker changed", {
        ...worker,
        name: "Wendy Park",
        email: "wendy.park@acme.example",
        version: 2,
      }),
    );
    await db
      .insertInto("people")
      .values({
        id: "auth0|dana",
        name: "Dana Whitlock",
        email: "dana@acme.example",
      })
      .execute();
    const asking = filesDataOf(db, storage, {
      openers: {
        [`account:${account.id}`]: [
          "tom@acme.example",
          "dana@acme.example",
          "wendy.park@acme.example",
        ],
      },
    });

    expect((await review(to("account", account), [], asking)).openers).toEqual([
      { name: "Dana Whitlock", email: "dana@acme.example", role: "Owner" },
      { name: null, email: "tom@acme.example", role: "Payroll manager" },
      {
        name: "Wendy Park",
        email: "wendy.park@acme.example",
        role: "Payroll manager",
      },
    ]);
  });

  it("says when our side has never sent them anything that could have reached them", async () => {
    const { worker, account, to } = await company();
    expect((await review(to("worker", worker))).firstSend).toBe(true);

    const id = await sent(files, { recipient: to("worker", worker) });

    expect((await review(to("worker", worker))).firstSend).toBe(false);
    expect((await review(to("account", account))).firstSend).toBe(true);

    // Taken back, as a wrong recipient's is.
    await db
      .updateTable("transfers")
      .set({ status: "recalled" })
      .where("id", "=", id)
      .execute();
    expect((await review(to("worker", worker))).firstSend).toBe(true);
  });

  describe("for a Worker", () => {
    /** Elena Rossi's review, beside these others in her Legal Entity. */
    const elena = async (others: string[], fileNames: string[]) => {
      const { payGroup, worker, account, to } = await company();
      await receive(
        db,
        workerEvent("Worker changed", {
          ...worker,
          name: "Elena Rossi",
          version: 2,
        }),
      );
      for (const name of others) {
        await receive(
          db,
          workerEvent(
            "Worker added",
            workerRecord({ name, accountId: null, payGroupId: payGroup.id }),
          ),
        );
      }
      return {
        named: (await review(to("worker", worker), fileNames)).named,
        toAccount: (await review(to("account", account), fileNames)).named,
      };
    };

    it("says which file names hold another's full name", async () => {
      const { named, toAccount } = await elena(
        ["Marcus Bell", "João O’Brien"],
        [
          "marcus_BELL-november.pdf",
          "Joao OBrien.pdf",
          "Marcus.pdf",
          "Marcus Bellamy.pdf",
          "Elena Rossi payslip.pdf",
        ],
      );

      expect(named).toEqual([
        { file: "marcus_BELL-november.pdf", worker: "Marcus Bell" },
        { file: "Joao OBrien.pdf", worker: "João O’Brien" },
      ]);
      expect(toAccount).toEqual([]);
    });

    it("isn't fooled by a namesake, or a name within their own", async () => {
      const { named } = await elena(
        ["Elena Rossi", "Lena Ross"],
        ["Elena Rossi.pdf"],
      );

      expect(named).toEqual([]);
    });

    it("counts someone Archived, but nobody in another Legal Entity", async () => {
      const { payGroup, worker, to } = await company();
      const leaver = workerRecord({
        name: "Marcus Bell",
        accountId: null,
        payGroupId: payGroup.id,
        archived: true,
      });
      await receive(db, workerEvent("Worker archived", leaver));

      expect(
        (
          await review(to("worker", worker), [
            "Marcus Bell.pdf",
            "Oliver Bennett.pdf",
          ])
        ).named,
      ).toEqual([{ file: "Marcus Bell.pdf", worker: "Marcus Bell" }]);
    });
  });
});

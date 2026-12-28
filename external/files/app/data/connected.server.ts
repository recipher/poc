// Who is Connected to a Legal Entity (docs/glossary/files.md), worked out
// from Files' Copies, so it may be seconds behind the Apps that keep them:
// whom a new Transfer about it may go to, or come from. The send form offers
// these, and Send asks again.
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { CounterpartyRef, CounterpartyType } from "../lib/transfers.ts";
import type { OwnCounterparty } from "./own-side.server.ts";
import type { Named } from "./transfer-reads.server.ts";

/** A Counterparty by its name now, and what tells it from its namesakes. */
export interface Counterparty extends CounterpartyRef {
  name: string;
  /** A Worker's own, or an Account's Owner's. */
  email: string | null;
  /** A Worker's Account, by name. */
  account: string | null;
  /** Its code, as the Copy has it. */
  country: string;
}

/**
 * What a new Transfer is about: a Legal Entity, or, for a Counterparty
 * Connected to none, the Operations team chosen instead.
 */
export type About =
  | { legalEntityId: string; operationsTeamId?: undefined }
  | { operationsTeamId: string; legalEntityId?: undefined };

/** Why nothing new may pass between a Counterparty and what it's about. */
export type ConnectionProblem =
  | "legalEntityArchived"
  | "counterpartyArchived"
  | "notConnected"
  /** An Operations team can't stand in: it has a Legal Entity to be about. */
  | "hasLegalEntity";

const typed = (type: CounterpartyType) => type;

/**
 * Each Counterparty Connected to each Legal Entity, whether or not either is
 * Archived:
 *
 * - each Payroll provider it names, or that runs one of its open Pay groups;
 * - its Account, or, for an Internal one, each Account with an EOR worker in
 *   one of its Pay groups;
 * - each Worker in one of its Pay groups. Its Legal Entity is null while the
 *   Pay group's Copy hasn't arrived.
 */
const connections = (db: Kysely<DB>) =>
  db
    .selectFrom("legalEntityCopies as entity")
    .select((eb) => [
      eb.ref("entity.id").$castTo<string | null>().as("legalEntityId"),
      eb.val(typed("payroll_provider")).as("type"),
      eb.ref("entity.payrollProviderId").$notNull().as("id"),
    ])
    .where("entity.payrollProviderId", "is not", null)
    .union(
      db
        .selectFrom("payGroupCopies as group")
        .select((eb) => [
          eb
            .ref("group.legalEntityId")
            .$castTo<string | null>()
            .as("legalEntityId"),
          eb.val(typed("payroll_provider")).as("type"),
          eb.ref("group.payrollProviderId").$notNull().as("id"),
        ])
        .where("group.payrollProviderId", "is not", null)
        .where("group.archived", "=", false),
    )
    .union(
      db
        .selectFrom("legalEntityCopies as entity")
        .select((eb) => [
          eb.ref("entity.id").$castTo<string | null>().as("legalEntityId"),
          eb.val(typed("account")).as("type"),
          eb.ref("entity.accountId").$notNull().as("id"),
        ])
        .where("entity.accountId", "is not", null),
    )
    .union(
      db
        .selectFrom("workerCopies as worker")
        .innerJoin("payGroupCopies as group", "group.id", "worker.payGroupId")
        .innerJoin(
          "legalEntityCopies as entity",
          "entity.id",
          "group.legalEntityId",
        )
        .select((eb) => [
          eb.ref("entity.id").$castTo<string | null>().as("legalEntityId"),
          eb.val(typed("account")).as("type"),
          eb.ref("worker.accountId").$notNull().as("id"),
        ])
        .where("worker.accountId", "is not", null)
        .where("worker.archived", "=", false)
        .where("entity.accountId", "is", null),
    )
    .union(
      db
        .selectFrom("workerCopies as worker")
        .leftJoin("payGroupCopies as group", "group.id", "worker.payGroupId")
        .select((eb) => [
          "group.legalEntityId",
          eb.val(typed("worker")).as("type"),
          "worker.id",
        ])
        .where("worker.payGroupId", "is not", null),
    );

/** Every Counterparty there could be, Archived ones included. */
export const counterparties = (db: Kysely<DB>) =>
  db
    .selectFrom("payrollProviderCopies as provider")
    .select((eb) => [
      eb.val(typed("payroll_provider")).as("type"),
      "provider.id",
      "provider.name",
      eb.lit(null).$castTo<string | null>().as("email"),
      eb.lit(null).$castTo<string | null>().as("account"),
      "provider.country",
      "provider.archived",
    ])
    .unionAll(
      db
        .selectFrom("accountCopies as account")
        .select((eb) => [
          eb.val(typed("account")).as("type"),
          "account.id",
          "account.name",
          "account.ownerEmail as email",
          eb.lit(null).$castTo<string | null>().as("account"),
          "account.country",
          "account.archived",
        ]),
    )
    .unionAll(
      db
        .selectFrom("workerCopies as worker")
        .leftJoin("accountCopies as account", "account.id", "worker.accountId")
        .select((eb) => [
          eb.val(typed("worker")).as("type"),
          "worker.id",
          "worker.name",
          "worker.email",
          "account.name as account",
          "worker.country",
          "worker.archived",
        ]),
    );

/** The open ones, by name, as a form offers them. */
const offered = (db: Kysely<DB>) =>
  db
    .selectFrom(counterparties(db).as("party"))
    .select([
      "party.type",
      "party.id",
      "party.name",
      "party.email",
      "party.account",
      "party.country",
    ])
    .where("party.archived", "=", false)
    .orderBy("party.name")
    .orderBy("party.id");

/**
 * Everyone Connected to the Legal Entity `legalEntityId` that something new
 * may pass between, by name: no Archived one, and nobody at all once it is.
 */
export function connectedTo(
  db: Kysely<DB>,
  legalEntityId: string,
): Promise<Counterparty[]> {
  return offered(db)
    .innerJoin(connections(db).as("connection"), (join) =>
      join
        .onRef("connection.type", "=", "party.type")
        .onRef("connection.id", "=", "party.id"),
    )
    .innerJoin(
      "legalEntityCopies as entity",
      "entity.id",
      "connection.legalEntityId",
    )
    .where("entity.id", "=", legalEntityId)
    .where("entity.archived", "=", false)
    .execute();
}

/**
 * The open Workers and Accounts Connected to no Legal Entity, by name. One
 * whose Legal Entity is Archived isn't here: nothing new goes to them until
 * it's restored or they're moved (ADR 0111). Nor is a Payroll provider,
 * which can't be sent to then.
 */
export function withoutLegalEntity(db: Kysely<DB>): Promise<Counterparty[]> {
  return offered(db)
    .where("party.type", "!=", "payroll_provider")
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom(connections(db).as("connection"))
            .select("connection.id")
            .whereRef("connection.type", "=", "party.type")
            .whereRef("connection.id", "=", "party.id"),
        ),
      ),
    )
    .execute();
}

/** A Legal Entity as a Counterparty Connected to it sees it. */
export interface OwnLegalEntity extends Named {
  /** The name of the Operations team that would get what's sent about it. */
  operationsTeam: string | null;
}

/**
 * The Legal Entities `counterparty` is Connected to that something new may be
 * about, by name: none Archived.
 */
export function legalEntitiesOf(
  db: Kysely<DB>,
  { type, id }: CounterpartyRef,
): Promise<OwnLegalEntity[]> {
  return db
    .selectFrom(connections(db).as("connection"))
    .innerJoin(
      "legalEntityCopies as entity",
      "entity.id",
      "connection.legalEntityId",
    )
    .leftJoin(
      "operationsTeamCopies as team",
      "team.id",
      "entity.operationsTeamId",
    )
    .select([
      "entity.id",
      "entity.legalName as name",
      "team.name as operationsTeam",
    ])
    .where("connection.type", "=", type)
    .where("connection.id", "=", id)
    .where("entity.archived", "=", false)
    .orderBy("entity.legalName")
    .orderBy("entity.id")
    .execute();
}

/**
 * `refs` by name, with whether each is Archived. One whose Copy hasn't
 * arrived goes by its id.
 */
export async function nameCounterparties(
  db: Kysely<DB>,
  refs: readonly CounterpartyRef[],
): Promise<OwnCounterparty[]> {
  if (refs.length === 0) return [];
  const copies = await db
    .selectFrom(counterparties(db).as("party"))
    .select(["type", "id", "name", "archived"])
    .where(
      "id",
      "in",
      refs.map(({ id }) => id),
    )
    .execute();
  return refs
    .map(({ type, id }) => {
      const copy = copies.find((each) => each.type === type && each.id === id);
      return {
        type,
        id,
        name: copy?.name ?? id,
        archived: copy?.archived ?? false,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Why nothing new may pass between `counterparty` and the Legal Entity it
 * would be about, or none, or `undefined` if it may.
 */
export async function connectionProblem(
  db: Kysely<DB>,
  { legalEntityId }: Pick<About, "legalEntityId">,
  { type, id }: CounterpartyRef,
): Promise<ConnectionProblem | undefined> {
  const party = await db
    .selectFrom(counterparties(db).as("party"))
    .select("archived")
    .where("type", "=", type)
    .where("id", "=", id)
    .executeTakeFirst();
  const connected = await db
    .selectFrom(connections(db).as("connection"))
    .leftJoin(
      "legalEntityCopies as entity",
      "entity.id",
      "connection.legalEntityId",
    )
    .select(["connection.legalEntityId", "entity.archived"])
    .where("connection.type", "=", type)
    .where("connection.id", "=", id)
    .execute();
  if (!party) return "notConnected";
  if (legalEntityId === undefined) {
    if (type === "payroll_provider") return "notConnected";
    if (connected.length > 0) return "hasLegalEntity";
  } else {
    const about = connected.find(
      (each) => each.legalEntityId === legalEntityId,
    );
    if (!about) return "notConnected";
    if (about.archived) return "legalEntityArchived";
  }
  return party.archived ? "counterpartyArchived" : undefined;
}

/** Every Worker of the Legal Entity `legalEntityId`, Archived ones included. */
export function workersOf(
  db: Kysely<DB>,
  legalEntityId: string,
): Promise<{ id: string; name: string }[]> {
  return db
    .selectFrom("workerCopies as worker")
    .innerJoin("payGroupCopies as group", "group.id", "worker.payGroupId")
    .select(["worker.id", "worker.name"])
    .where("group.legalEntityId", "=", legalEntityId)
    .orderBy("worker.name")
    .orderBy("worker.id")
    .execute();
}

// A Payroll provider's members and email domains (ADR 0110): who exchanges
// files with us for it. Each member is an email, whose membership ends 6
// months after it starts or is last renewed. Both are kept with the
// provider's History; the members are announced with it, and FGA follows
// through the tuple outbox.
import { type Author, newId, SYSTEM } from "@poc/db";
import {
  type EmailChangedDetail,
  emailChangeReason,
  type EntitiesEvent,
  entitiesSource,
  payrollProviderMembershipsEndingDetailType,
  toEmailKey,
} from "@poc/events";
import { addToOutbox, type Publisher } from "@poc/events/server";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  endingSoonUntil,
  membershipEndFrom,
  type PayrollProviderMember,
  toDomain,
} from "../lib/payroll-provider-members.ts";
import type { PayrollProviderKind } from "../lib/payroll-providers.ts";
import { todayInUk } from "../lib/uk-days.ts";
import { ulid } from "../lib/ulid.ts";
import {
  changingMembers,
  isAtOneOf,
  type MemberOptions,
  type MembersChange,
  type MembersResult,
  type MemberWrites,
  requireOwnDomains,
} from "./member-writes.server.ts";

type NotMember = { ok: false; failure: "notMember" };
type Archived = { ok: false; failure: "archived" };

export type AddPayrollProviderMemberRefusal =
  | Archived
  | { ok: false; failure: "alreadyMember" }
  | { ok: false; failure: "otherDomain"; domains: readonly string[] };

export type AddPayrollProviderDomainRefusal =
  | Archived
  | {
      ok: false;
      failure: "internal" | "ownDomain" | "ownDomainsUnknown" | "alreadyListed";
    };

type Result<Refusal> = MembersResult<PayrollProviderMember, Refusal>;

export interface PayrollProviderMembership {
  domains: string[];
  members: PayrollProviderMember[];
}

export interface PayrollProviderMembersData {
  findPayrollProviderMembership(
    id: string | undefined,
  ): Promise<PayrollProviderMembership>;
  addPayrollProviderMember(
    id: string,
    email: string,
  ): Promise<Result<AddPayrollProviderMemberRefusal>>;
  renewPayrollProviderMembers(
    id: string,
    email?: string,
  ): Promise<Result<Archived | NotMember>>;
  removePayrollProviderMember(
    id: string,
    email: string,
  ): Promise<Result<NotMember>>;
  addPayrollProviderDomain(
    id: string,
    domain: string,
  ): Promise<Result<AddPayrollProviderDomainRefusal>>;
  removePayrollProviderDomain(
    id: string,
    domain: string,
  ): Promise<Result<Archived>>;
}

export function createPayrollProviderMembersData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<EntitiesEvent> | undefined,
  { writer, ownDomains, today = todayInUk }: MemberOptions,
): PayrollProviderMembersData {
  const writes = { author, publisher, writer };
  const changing = <Refusal extends { ok: false }>(
    id: string,
    change: Parameters<typeof changingProvider<Refusal>>[3],
  ) => changingProvider<Refusal>(db, id, writes, change);

  return {
    async findPayrollProviderMembership(id) {
      if (id === undefined || !ulid.test(id)) {
        return { domains: [], members: [] };
      }
      const { domains, members } = await membershipIn(db, id);
      return { domains, members };
    },

    async addPayrollProviderMember(id, typed) {
      const email = toEmailKey(typed);
      return changing<AddPayrollProviderMemberRefusal>(
        id,
        async (trx, provider) => {
          if (provider.archived) return { ok: false, failure: "archived" };
          const domains = domainsFor(provider, ownDomains);
          if (!isAtOneOf(email, domains)) {
            return { ok: false, failure: "otherDomain", domains };
          }
          if (memberIn(provider, email)) {
            return { ok: false, failure: "alreadyMember" };
          }
          await startMembership(trx, id, {
            email,
            endsOn: membershipEndFrom(today()),
          });
        },
      );
    },

    async renewPayrollProviderMembers(id, typed) {
      const email = typed === undefined ? undefined : toEmailKey(typed);
      return changing<Archived | NotMember>(id, async (trx, provider) => {
        if (provider.archived) return { ok: false, failure: "archived" };
        if (email !== undefined && !memberIn(provider, email)) {
          return { ok: false, failure: "notMember" };
        }
        await trx
          .updateTable("payrollProviderMembers")
          .set({ endsOn: membershipEndFrom(today()) })
          .where("payrollProviderId", "=", id)
          .where("removed", "=", false)
          .$if(email !== undefined, (qb) => qb.where("email", "=", email!))
          .execute();
      });
    },

    async removePayrollProviderMember(id, typed) {
      const email = toEmailKey(typed);
      return changing<NotMember>(id, async (trx, provider) => {
        if (!memberIn(provider, email)) {
          return { ok: false, failure: "notMember" };
        }
        await endMemberships(trx, id, [email]);
      });
    },

    async addPayrollProviderDomain(id, typed) {
      const domain = toDomain(typed);
      return changing<AddPayrollProviderDomainRefusal>(
        id,
        async (trx, { archived, kind, domains }) => {
          if (archived) return { ok: false, failure: "archived" };
          if (kind === "internal") return { ok: false, failure: "internal" };
          if (ownDomains.length === 0) {
            return { ok: false, failure: "ownDomainsUnknown" };
          }
          if (ownDomains.includes(domain)) {
            return { ok: false, failure: "ownDomain" };
          }
          if (domains.includes(domain)) {
            return { ok: false, failure: "alreadyListed" };
          }
          await setDomains(trx, id, [...domains, domain].sort());
        },
      );
    },

    async removePayrollProviderDomain(id, typed) {
      const domain = toDomain(typed);
      return changing<Archived>(
        id,
        async (trx, { archived, domains, members }) => {
          if (archived) return { ok: false, failure: "archived" };
          if (!domains.includes(domain)) return;
          await setDomains(
            trx,
            id,
            domains.filter((each) => each !== domain),
          );
          await endMemberships(
            trx,
            id,
            members
              .map(({ email }) => email)
              .filter((email) => isAtOneOf(email, [domain])),
          );
        },
      );
    },
  };
}

export async function movePayrollProviderMember(
  db: Kysely<DB>,
  { publisher, writer, ownDomains }: MemberWrites,
  { from, to }: Pick<EmailChangedDetail, "from" | "to">,
): Promise<void> {
  if (from === to) return;
  const providers = await db
    .selectFrom("payrollProviderMembers")
    .select("payrollProviderId as id")
    .where("email", "=", from)
    .where("removed", "=", false)
    .orderBy("payrollProviderId")
    .execute();
  const how = {
    author: SYSTEM,
    publisher,
    writer,
    reason: emailChangeReason,
  };
  for (const { id } of providers) {
    await changingProvider(db, id, how, async (trx, provider) => {
      // Removed, or ended, since they were listed.
      if (!memberIn(provider, from)) return;
      if (provider.kind === "internal") requireOwnDomains(ownDomains);
      if (
        isAtOneOf(to, domainsFor(provider, ownDomains)) &&
        // One they had with the new email already stays as it is.
        !memberIn(provider, to)
      ) {
        const { endsOn, remindedFor } = await trx
          .selectFrom("payrollProviderMembers")
          .select(["endsOn", "remindedFor"])
          .where("payrollProviderId", "=", id)
          .where("email", "=", from)
          .executeTakeFirstOrThrow();
        await startMembership(trx, id, { email: to, endsOn, remindedFor });
      }
      await endMemberships(trx, id, [from]);
    });
  }
}

export const notRenewedReason = "Not renewed";

export async function endPayrollProviderMemberships(
  db: Kysely<DB>,
  { publisher, writer }: Pick<MembersChange, "publisher" | "writer">,
  today: string,
  id?: string,
): Promise<number> {
  const due = await db
    .selectFrom("payrollProviderMembers")
    .select("payrollProviderId as id")
    .distinct()
    .where("removed", "=", false)
    .where("endsOn", "<=", today)
    .$if(id !== undefined, (qb) => qb.where("payrollProviderId", "=", id!))
    .orderBy("payrollProviderId")
    .execute();
  const how = { author: SYSTEM, publisher, writer, reason: notRenewedReason };
  let ended = 0;
  for (const { id } of due) {
    await changingProvider(db, id, how, async (trx, { members }) => {
      // Read again under the lock, so one just renewed stays.
      const over = members.filter(({ endsOn }) => endsOn <= today);
      await endMemberships(
        trx,
        id,
        over.map(({ email }) => email),
      );
      ended += over.length;
    });
  }
  return ended;
}

export async function announceMembershipsEnding(
  db: Kysely<DB>,
  today: string,
): Promise<number> {
  const endingSoon = (trx: Kysely<DB>) =>
    trx
      .selectFrom("payrollProviderMembers")
      .innerJoin(
        "payrollProviders",
        "payrollProviders.id",
        "payrollProviderMembers.payrollProviderId",
      )
      .where("payrollProviders.archived", "=", false)
      .where("removed", "=", false)
      .where("endsOn", ">", today)
      .where("endsOn", "<=", endingSoonUntil(today))
      .where((eb) => eb("remindedFor", "is distinct from", eb.ref("endsOn")));
  const providers = await endingSoon(db)
    .select("payrollProviders.id")
    .distinct()
    .orderBy("payrollProviders.id")
    .execute();
  let announced = 0;
  for (const { id } of providers) {
    await db.transaction().execute(async (trx) => {
      // Locked, as every change to its members locks it.
      const { name } = await trx
        .selectFrom("payrollProviders")
        .select("name")
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirstOrThrow();
      const members = await endingSoon(trx)
        .select(["email", "endsOn"])
        .where("payrollProviders.id", "=", id)
        .orderBy("email")
        .execute();
      if (members.length === 0) return;
      await trx
        .updateTable("payrollProviderMembers")
        .set((eb) => ({ remindedFor: eb.ref("endsOn") }))
        .where("payrollProviderId", "=", id)
        .where(
          "email",
          "in",
          members.map(({ email }) => email),
        )
        .execute();
      await addToOutbox(trx, {
        source: entitiesSource,
        detailType: payrollProviderMembershipsEndingDetailType,
        detail: {
          id: newId(),
          by: SYSTEM,
          payrollProviderId: id,
          payrollProviderName: name,
          members,
        },
      } satisfies EntitiesEvent);
      announced += 1;
    });
  }
  return announced;
}

interface ProviderState extends PayrollProviderMembership {
  kind: PayrollProviderKind;
}

function changingProvider<Refusal extends { ok: false } = never>(
  db: Kysely<DB>,
  id: string,
  how: MembersChange,
  change: (
    trx: Transaction<DB>,
    provider: ProviderState & { archived: boolean },
  ) => Promise<Refusal | void>,
): Promise<Result<Refusal>> {
  return changingMembers<PayrollProviderMember, ProviderState, Refusal>(
    db,
    "payrollProviders",
    id,
    membershipIn,
    how,
    change,
  );
}

export async function membershipIn(
  db: Kysely<DB>,
  id: string,
): Promise<ProviderState> {
  const provider = await db
    .selectFrom("payrollProviders")
    .select(["kind", "domains"])
    .where("id", "=", id)
    .executeTakeFirst();
  const members = await db
    .selectFrom("payrollProviderMembers")
    .select(["email", "endsOn"])
    .where("payrollProviderId", "=", id)
    .where("removed", "=", false)
    .orderBy("email")
    .execute();
  return {
    kind: provider?.kind ?? "external",
    domains: provider?.domains ?? [],
    members,
  };
}

const domainsFor = (
  { kind, domains }: Pick<ProviderState, "kind" | "domains">,
  ownDomains: readonly string[],
) => (kind === "internal" ? ownDomains : domains);

const memberIn = ({ members }: Pick<ProviderState, "members">, email: string) =>
  members.find((member) => member.email === email);

const setDomains = (trx: Transaction<DB>, id: string, domains: string[]) =>
  trx
    .updateTable("payrollProviders")
    .set({ domains })
    .where("id", "=", id)
    .execute();

async function startMembership(
  trx: Transaction<DB>,
  id: string,
  {
    email,
    endsOn,
    remindedFor = null,
  }: PayrollProviderMember & { remindedFor?: string | null },
): Promise<void> {
  const membership = { endsOn, remindedFor, removed: false };
  await trx
    .insertInto("payrollProviderMembers")
    .values({ payrollProviderId: id, email, ...membership })
    .onConflict((oc) =>
      oc.columns(["payrollProviderId", "email"]).doUpdateSet(membership),
    )
    .execute();
}

async function endMemberships(
  trx: Transaction<DB>,
  id: string,
  emails: string[],
): Promise<void> {
  if (emails.length === 0) return;
  await trx
    .updateTable("payrollProviderMembers")
    .set({ removed: true })
    .where("payrollProviderId", "=", id)
    .where("email", "in", emails)
    .execute();
}

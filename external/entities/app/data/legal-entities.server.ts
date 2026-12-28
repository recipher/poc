import {
  authorOf,
  contains,
  newId,
  pageSize,
  type Author,
  type Result,
} from "@poc/db";
import {
  entitiesSource,
  legalEntityDetailTypes,
  type EntitiesEvent,
  type LegalEntityEvent,
  type LegalEntityRecord,
  type PayGroupEvent,
} from "@poc/events";
import {
  addToOutbox,
  drainAfterWrite,
  type Publisher,
} from "@poc/events/server";
import {
  addChange,
  readHistory,
  type NewChange,
  type RecordChangesPage,
} from "@poc/history";
import type { Asker, Viewable } from "@poc/fga";
import { listCache } from "@poc/fga/server";
import type { Country } from "@poc/ui/lib/countries";
import {
  sql,
  type Kysely,
  type RawBuilder,
  type Selectable,
  type Transaction,
} from "kysely";
import { createContext } from "react-router";

import type { DB, LegalEntities } from "../../db/types.ts";
import type { PayGroup, PayGroupStructure } from "../lib/pay-groups.ts";
import {
  milestoneSetKindOf,
  type MilestoneSetRefusal,
} from "../lib/pay-group-milestone-sets.ts";
import type { OperationsTeamRefusal } from "../lib/operations-teams.ts";
import type { PayrollProviderRefusal } from "../lib/payroll-provider-refusals.ts";
import { regularCycleOf } from "../lib/schedules/schedule-keys.ts";
import { ulid } from "../lib/ulid.ts";
import type {
  LegalEntityEdit,
  LegalEntityInput,
} from "./legal-entity-input.server.ts";
import type { PayGroupInput } from "./pay-group-input.server.ts";
import {
  applyStructureChange,
  payGroupStructureOf,
} from "./pay-group-structure.server.ts";
import {
  payGroupChangeFields,
  payGroupColumns,
  payGroupEventOf,
  payGroupOf,
  payDateStructureColumnsOf,
  writtenPayGroupColumns,
  type WrittenPayGroup,
} from "./pay-groups.server.ts";
import {
  createMilestoneSetsData,
  type MilestoneSetsData,
} from "./milestone-sets.server.ts";
import {
  createPayGroupMilestoneSetData,
  milestoneSetChangeValue,
  refuseNewMilestoneSet,
  type PayGroupMilestoneSetData,
} from "./pay-group-milestone-sets.server.ts";
import type { MemberOptions } from "./member-writes.server.ts";
import {
  createOperationsTeamsData,
  refuseNewOperationsTeam,
  type OperationsTeamsData,
} from "./operations-teams.server.ts";
import { payrollProvidersConfirmed } from "./legal-entity-access.server.ts";
import {
  createPayrollProviderUseData,
  legalEntityRunBy,
  refuseNewPayrollProvider,
  type PayrollProviderListing,
  type PayrollProviderUseData,
} from "./payroll-provider-use.server.ts";
import {
  createPayrollProvidersData,
  type PayrollProvidersData,
} from "./payroll-providers.server.ts";
import {
  createWorkingWeeksData,
  type WorkingWeeksData,
} from "./working-weeks.server.ts";
import {
  createPartyHolidaysData,
  type PartyHolidaysData,
} from "./party-holidays.server.ts";
import {
  createOffCyclesData,
  type OffCyclesData,
} from "./off-cycles.server.ts";
import { createSchedulesData, type SchedulesData } from "./schedules.server.ts";
import {
  createSupplementaryCyclesData,
  type SupplementaryCyclesData,
} from "./supplementary-cycles.server.ts";
import { discardDraftsOnArchive } from "./schedule-archive.server.ts";
import {
  createWorkersData,
  legalEntityViewable,
  type WorkersData,
} from "./workers.server.ts";
import { isUniqueClash, updatedBy } from "./writes.server.ts";
import { pageOfMatches, type Paged } from "./paging.server.ts";

/**
 * A Legal Entity to add, with its first Pay group, as Add a legal entity
 * gives them: no Legal Entity is ever added without one.
 */
export interface NewLegalEntity extends LegalEntityInput {
  firstPayGroup: PayGroupInput;
}

/** An Account as Entities' Copy holds it, for Belongs to. */
export interface AccountListing {
  id: string;
  name: string;
  archived: boolean;
}

/**
 * A Legal Entity's Operations team, as the pages name it: its id and name.
 * It's never Archived, which no team operating a Legal Entity can be.
 */
export interface OperationsTeamListing {
  id: string;
  name: string;
}

/**
 * A Legal Entity as the pages show one: no audit columns. `belongsTo` is
 * the Account it belongs to, from Entities' Copy of Accounts, or `null` for
 * an Internal Legal Entity. `payrollProvider` is the Payroll provider that
 * runs it, which every Legal Entity has. `operationsTeam` is the Operations
 * team that operates it, which all its Pay groups follow: `null` only for
 * one from before Operations teams, until it's next edited.
 */
export interface LegalEntity {
  id: string;
  legalName: string;
  country: Country;
  /** Its Region within `country`, by code, or `null` for none. */
  region: string | null;
  registrationNumber: string | null;
  archived: boolean;
  belongsTo: AccountListing | null;
  payrollProvider: PayrollProviderListing;
  operationsTeam: OperationsTeamListing | null;
}

/** A Legal Entity, as a list of those a User may view has it. */
export interface ListedLegalEntity extends LegalEntity {
  /**
   * Whether it's an Internal one the User sees as the Employer of record of
   * their Accounts' EOR workers (ADR 0064): never, for an Administrator.
   */
  employerOfRecord: boolean;
}

/** A page of the Legal Entities list. */
export interface LegalEntitiesPage extends Paged {
  /** At most a page's size of Legal Entities, by legal name and then id. */
  legalEntities: ListedLegalEntity[];
}

/**
 * Whom the list is filtered to: `internal` for the Internal Legal Entities,
 * or an Account's id. None is All.
 */
export type BelongsTo = "internal" | (string & {});

/**
 * The Legal Entity already holding a registration number in a Country,
 * which no other may hold.
 */
export interface RegistrationHolder {
  legalName: string;
  archived: boolean;
}

/**
 * A write refused because `holder` already has the Legal Entity's
 * registration number in its Country.
 */
interface RegistrationNumberTaken {
  ok: false;
  failure: "registrationNumberTaken";
  holder: RegistrationHolder;
}

/**
 * What adding a Legal Entity did: added it, or refused it because the
 * Account it's to belong to is Archived (`accountArchived`) or unknown to
 * Entities' Copy (`accountUnavailable`), because its Payroll provider is
 * Archived or unknown (`PayrollProviderRefusal`), or its first Pay group's
 * own one is (the same, `of` `firstPayGroup`), because its Operations team
 * is Archived or unknown (`OperationsTeamRefusal`), because its first Pay
 * group's own Milestone set is refused (`MilestoneSetRefusal`), or because
 * `holder` already has its registration number in its Country
 * (`registrationNumberTaken`).
 */
export type AddLegalEntityResult =
  | Result<
      LegalEntity,
      | "accountArchived"
      | "accountUnavailable"
      | PayrollProviderRefusal
      | OperationsTeamRefusal
      | MilestoneSetRefusal
    >
  | { ok: false; failure: PayrollProviderRefusal; of: "firstPayGroup" }
  | RegistrationNumberTaken;

/**
 * What editing a Legal Entity did: saved it, or refused it because there's
 * none with its id (`notFound`), because it's Archived (`archived`),
 * because the Payroll provider it newly chose is Archived or unknown
 * (`PayrollProviderRefusal`), as is the Operations team it newly chose
 * (`OperationsTeamRefusal`), or because `holder` already has its
 * registration number in its Country (`registrationNumberTaken`).
 */
export type EditLegalEntityResult =
  | Result<
      LegalEntity,
      "notFound" | "archived" | PayrollProviderRefusal | OperationsTeamRefusal
    >
  | RegistrationNumberTaken;

/**
 * What Archiving or restoring a Pay group did: wrote it, or refused it
 * because its Legal Entity or the Pay group is unknown, or the Pay group is
 * another Legal Entity's (`notFound`), because its Legal Entity is Archived
 * (`archived`), or, for an Archive, because it's the Legal Entity's last
 * open Pay group (`lastOpenPayGroup`).
 */
export type ArchivePayGroupResult = Result<
  PayGroup,
  "notFound" | "archived" | "lastOpenPayGroup"
>;

/** What restoring a Pay group did, as `ArchivePayGroupResult` says. */
export type RestorePayGroupResult = Result<PayGroup, "notFound" | "archived">;

/**
 * One of a Legal Entity's Pay groups, Archived or not, holding a name,
 * which no other of its Pay groups may hold, ignoring case.
 */
export interface PayGroupNameHolder {
  name: string;
  archived: boolean;
}

/**
 * What adding or editing a Pay group did: saved it, or refused it because
 * its Legal Entity or the Pay group is unknown, or the Pay group is another
 * Legal Entity's (`notFound`), because its Legal Entity is Archived
 * (`archived`), because the Payroll provider it newly names is Archived or
 * unknown (`PayrollProviderRefusal`), because the Milestone set it newly
 * names is unknown, of another Pay frequency or kind, or Archived
 * (`MilestoneSetRefusal`), or because `holder`, another of the Legal
 * Entity's Pay groups, has its name (`nameTaken`), or because it changes
 * the Pay frequency or Period start of a Pay group with Live Schedules
 * (`structureFixed`, ADR 0060).
 */
export type SavePayGroupResult =
  | Result<
      PayGroup,
      | "notFound"
      | "archived"
      | "structureFixed"
      | PayrollProviderRefusal
      | MilestoneSetRefusal
    >
  | { ok: false; failure: "nameTaken"; holder: PayGroupNameHolder };

/**
 * What Entities' loaders read and its actions write, for one request's
 * User: its Legal Entities and their Pay groups here, its Payroll providers
 * from `PayrollProvidersData`, what uses them from
 * `PayrollProviderUseData`, its Milestone sets from `MilestoneSetsData`,
 * the ones its Pay groups use from `PayGroupMilestoneSetData`, its
 * Working weeks from `WorkingWeeksData`, its Operations teams from
 * `OperationsTeamsData`, what its Schedules section
 * lists from `SchedulesData`, Pay groups' Supplementary cycles from
 * `SupplementaryCyclesData` and Off-cycles from `OffCyclesData`, Parties' Holidays and Closures from
 * `PartyHolidaysData`, and its Copy of Workers from `WorkersData`.
 */
export interface EntitiesData
  extends
    PayrollProvidersData,
    PayrollProviderUseData,
    MilestoneSetsData,
    PayGroupMilestoneSetData,
    WorkingWeeksData,
    OperationsTeamsData,
    SchedulesData,
    SupplementaryCyclesData,
    OffCyclesData,
    PartyHolidaysData,
    WorkersData {
  /**
   * Page `page` (1 by default) of the Legal Entities whose legal name or
   * registration number contains `query`, ignoring case (and spaces, in a
   * registration number), by legal name and then id, `size` (`pageSize` by
   * default) to a page. Every one for a blank query. Only those belonging to
   * `belongsTo`, if given, whether or not its Account is Archived, and, for
   * an Account, the Internal ones employing its EOR workers too, as Home
   * counts them (ADR 0108), but for an Account that's not one of
   * `viewable`'s, or it would tell the User whom else an Employer of record
   * they share employs for. Only those in `country`, if given.
   * Leaves Archived Legal Entities out, or, with `archived`, lists only
   * them. Only those of the Accounts `viewable` names, if it names any (ADR 0062), and
   * the Internal ones employing those Accounts' EOR workers, by Entities'
   * Copy of Workers, read live (ADR 0064): `all` by default. And, whoever
   * they belong to, those that name one of the Payroll providers
   * `payrollProviders`, or have a Pay group one of them runs now (ADR
   * 0110): none by default. A page past the end is the last.
   */
  searchLegalEntities(
    query: string,
    options?: {
      belongsTo?: BelongsTo;
      country?: Country;
      archived?: boolean;
      page?: number;
      size?: number;
      viewable?: Viewable;
      payrollProviders?: readonly string[];
    },
  ): Promise<LegalEntitiesPage>;
  /**
   * Entities' Copy of every Account, or of those `viewable` names, by name
   * and then id, Archived ones too.
   */
  listAccounts(viewable?: Viewable): Promise<AccountListing[]>;
  /**
   * The Accounts whose Legal Entities `asker`'s User may view:
   * `can_view_legal_entities` on `account`, by ListObjects, cached in
   * Entities' database (ADRs 0035, 0062), or `all` for an Administrator.
   * Throws `FgaUnavailable` when FGA doesn't answer and nothing is cached.
   */
  viewableAccounts(asker: Asker): Promise<Viewable>;
  /**
   * The Payroll providers `asker`'s User is a member of, whose Legal
   * Entities a list shows them (ADR 0110): `can_view_legal_entities` on
   * `payroll_provider`, by ListObjects, cached as `viewableAccounts` is,
   * each confirmed by a live Check, so that a removed member's list, or an
   * Archived provider's, empties within FGA's lag for reads (ADR 0036),
   * however long the cached answer has left. None for an
   * Administrator, whom `viewableAccounts` shows every one. Throws
   * `FgaUnavailable` when FGA doesn't answer.
   */
  memberPayrollProviders(asker: Asker): Promise<string[]>;
  /**
   * The Legal Entity with `id`, Archived or not, or `undefined` if there's
   * none, a malformed `id` included.
   */
  findLegalEntity(id: string | undefined): Promise<LegalEntity | undefined>;
  /**
   * Adds a Legal Entity with a new id, by the User, belonging to whom
   * `input.belongsTo` says: `internal`, or an Account in Entities' Copy
   * that isn't Archived, checked as it's written, with its first Pay group,
   * `input.firstPayGroup`, run by the Payroll provider
   * `input.payrollProviderId`, which must be open, checked as it's written,
   * as must the first Pay group's own, if it names one, and operated by
   * the Operations team `input.operationsTeamId`, which must be open too.
   * It, its Pay group, their Added Changes, the Legal Entity's first, which
   * records whom it belongs to as the Account's id or `internal` and its
   * Payroll provider and Operations team by id, its `Legal Entity added`
   * Event and then its Pay group's `Pay group added` commit together, or,
   * if any fails, none does. Refused if another Legal Entity, Archived or
   * not, has its registration number in its Country, ignoring case and
   * spaces: the unique index decides, so of two added at once, the second
   * is refused.
   */
  addLegalEntity(input: NewLegalEntity): Promise<AddLegalEntityResult>;
  /**
   * Saves the Legal Entity with `id`'s legal name, Country, Payroll
   * provider, Operations team and registration number as `input` gives
   * them, by the User, unless it's Archived. Whom it belongs to never
   * changes. A Payroll provider or Operations team it newly chooses must be
   * open, checked as it's written; the Payroll provider it has stays,
   * Archived or not. Its Operations team's own History records nothing.
   * It, its Edited Change, of only the fields that changed, and its `Legal
   * Entity changed` Event commit together; a save that changes nothing
   * writes and announces nothing. The last save wins: there's no version
   * check. Refused, as adding is, if another Legal Entity, Archived or
   * not, has its registration number in its Country.
   */
  editLegalEntity(
    id: string,
    input: LegalEntityEdit,
  ): Promise<EditLegalEntityResult>;
  /**
   * Archives the Legal Entity with `id`, by the User: it leaves the list but
   * still opens by its id. Allowed whether or not the Account it belongs to
   * is Archived. Archiving an Archived one writes nothing, adds no Change
   * and announces nothing; otherwise it, its Archived Change and its
   * `Legal Entity archived` Event commit together, discarding every Draft
   * of its Pay groups, whose rows it locks in id order once it's locked
   * its own. Restoring brings none back.
   */
  archiveLegalEntity(id: string): Promise<Result<LegalEntity, "notFound">>;
  /**
   * Restores the Archived Legal Entity with `id` to the list, by the User,
   * as `archiveLegalEntity` Archives one. It never clashes on registration
   * number, which an Archived one still holds.
   */
  restoreLegalEntity(id: string): Promise<Result<LegalEntity, "notFound">>;
  /**
   * The Pay groups of the Legal Entity with `legalEntityId`, Archived or
   * not: open ones first, then Archived ones, each by name, ignoring case,
   * and then id. None for an unknown or malformed id.
   */
  listPayGroups(legalEntityId: string | undefined): Promise<PayGroup[]>;
  /**
   * The Legal Entity `legalEntityId`'s Pay group `payGroupId`, Archived or
   * not, or `undefined` for an unknown or malformed id, or another Legal
   * Entity's Pay group.
   */
  findPayGroup(
    legalEntityId: string | undefined,
    payGroupId: string | undefined,
  ): Promise<PayGroup | undefined>;
  /**
   * Adds a Pay group to the Legal Entity `legalEntityId`, by the User. It,
   * its Added Change and its `Pay group added` Event commit together, so a
   * refused or rolled-back add announces nothing. Refused for an Archived
   * Legal Entity, for an own Payroll provider that's Archived or unknown,
   * checked as it's written, and if another of its Pay groups, Archived or
   * not, has the name, ignoring case: the unique index decides, so of two
   * added at once, the second is refused.
   */
  addPayGroup(
    legalEntityId: string,
    input: PayGroupInput,
  ): Promise<SavePayGroupResult>;
  /**
   * Saves the Legal Entity `legalEntityId`'s Pay group `payGroupId` as
   * `input` gives it, by the User: every field, but never whose it is. It,
   * its Edited Change, of only the fields that changed, and its `Pay group
   * changed` Event commit together, the Event announced even when only
   * fields it doesn't carry changed, so a Copy's `version` keeps up; a save
   * that changes nothing writes and announces nothing. The last save
   * wins: there's no version check. Refused as `addPayGroup` is, but it
   * keeps its own Payroll provider, Archived or not: only one it newly
   * names is checked. It locks the Pay group's row, so a new Pay frequency
   * or Period start is refused (`structureFixed`) if, under the lock, it
   * has a Live Schedule, and otherwise discards its Drafts with it
   * (`applyStructureChange`, ADR 0060).
   */
  editPayGroup(
    legalEntityId: string,
    payGroupId: string,
    input: PayGroupInput,
  ): Promise<SavePayGroupResult>;
  /**
   * What the Pay group `payGroupId`'s Schedules make of its Edit form
   * (`PayGroupStructure`, ADR 0060): none for a malformed id.
   */
  findPayGroupStructure(payGroupId: string): Promise<PayGroupStructure>;
  /**
   * Archives the Legal Entity `legalEntityId`'s Pay group `payGroupId`, by
   * the User: the Pay groups tab shows it, last, under Show archived. It, its Archived
   * Change and its `Pay group archived` Event commit together. Archiving an
   * Archived one writes and announces nothing. Refused if none of the Legal
   * Entity's other Pay groups would be left open: the Legal Entity's row is
   * locked first, so of two Archives at once, the second sees the first's
   * and is refused. It
   * discards the Pay group's Drafts, its Live and Superseded Schedules
   * staying; restoring brings none back.
   */
  archivePayGroup(
    legalEntityId: string,
    payGroupId: string,
  ): Promise<ArchivePayGroupResult>;
  /**
   * Restores the Archived Pay group, as `archivePayGroup` Archives one. It
   * never clashes on name, which an Archived one keeps.
   */
  restorePayGroup(
    legalEntityId: string,
    payGroupId: string,
  ): Promise<RestorePayGroupResult>;
  /**
   * Page `page` (1 by default) of the History of the Legal Entity with
   * `id`, its Pay groups' and their Supplementary cycles', Archived ones
   * included, as one, newest first, `size` (`pageSize` by default) to a
   * page. Each Change says which record it's to: `legal-entity`,
   * `pay-group` or `supplementary-cycle`, and its id. A page past the end
   * is the last.
   */
  listChanges(
    id: string,
    options?: { page?: number; size?: number },
  ): Promise<RecordChangesPage>;
}

/** The request's Entities data, which the root middleware sets. */
export const entitiesDataContext = createContext<EntitiesData>();

/**
 * The Legal Entities, each with the Copy of the Account it belongs to, its
 * Payroll provider and its Operations team, if it has one.
 */
function withAccounts(db: Kysely<DB>) {
  return db
    .selectFrom("legalEntities")
    .leftJoin("accountCopies", "accountCopies.id", "legalEntities.accountId")
    .innerJoin(
      "payrollProviders",
      "payrollProviders.id",
      "legalEntities.payrollProviderId",
    )
    .leftJoin(
      "operationsTeams",
      "operationsTeams.id",
      "legalEntities.operationsTeamId",
    );
}

/** A Legal Entity's columns, as the pages show them. */
function selectShown<Q extends ReturnType<typeof withAccounts>>(query: Q) {
  return query.select([
    "legalEntities.id",
    "legalEntities.legalName",
    "legalEntities.country",
    "legalEntities.region",
    "legalEntities.registrationNumber",
    "legalEntities.archived",
    "legalEntities.accountId",
    "accountCopies.name as accountName",
    "accountCopies.archived as accountArchived",
    "legalEntities.payrollProviderId",
    "payrollProviders.name as payrollProviderName",
    "payrollProviders.archived as payrollProviderArchived",
    "legalEntities.operationsTeamId",
    "operationsTeams.name as operationsTeamName",
  ]);
}

/** The Legal Entity, as the pages show it, from a row `selectShown` read. */
function legalEntityOf(row: {
  id: string;
  legalName: string;
  country: Country;
  region: string | null;
  registrationNumber: string | null;
  archived: boolean;
  accountId: string | null;
  accountName: string | null;
  accountArchived: boolean | null;
  payrollProviderId: string;
  payrollProviderName: string;
  payrollProviderArchived: boolean;
  operationsTeamId: string | null;
  operationsTeamName: string | null;
}): LegalEntity {
  const {
    accountId,
    accountName,
    accountArchived,
    payrollProviderId,
    payrollProviderName,
    payrollProviderArchived,
    operationsTeamId,
    operationsTeamName,
    ...rest
  } = row;
  return {
    ...rest,
    operationsTeam:
      operationsTeamId === null
        ? null
        : {
            id: operationsTeamId,
            name: operationsTeamName ?? operationsTeamId,
          },
    payrollProvider: {
      id: payrollProviderId,
      name: payrollProviderName,
      archived: payrollProviderArchived,
    },
    belongsTo:
      accountId === null
        ? null
        : {
            id: accountId,
            // An Account the Copy hasn't heard of yet shows by its id.
            name: accountName ?? accountId,
            archived: accountArchived ?? false,
          },
  };
}

/**
 * Entities' data, read and written as `user`, whom writes record as their
 * Author (`authorOf`: only their id, name and email). Each write adds its
 * Event to the outbox in its own transaction, and drains the outbox to
 * `publisher` once it commits (ADR 0044): an Event it can't publish stays
 * for the next drain or `EntitiesOutboxSweep`. `members` says where the
 * writes that change an Operations team's or a Payroll provider's members
 * put their tuples, which domains are ours, with none of which nobody can be
 * added to a team or an Internal provider, and which day it is.
 */
export function createEntitiesData(
  db: Kysely<DB>,
  user: Author,
  publisher: Publisher<EntitiesEvent>,
  members?: MemberOptions,
): EntitiesData {
  const author = authorOf(user);
  const updatedByAuthor = updatedBy(author);

  /**
   * Adds to the outbox, in `trx`, the Event of a `kind` write by the User
   * that left a Legal Entity as `row`: the whole Legal Entity, with its
   * Closures and Worked Holidays as they stand in `trx`, and `before`
   * unless it's `null`.
   */
  async function announceLegalEntity(
    trx: Transaction<DB>,
    kind: keyof typeof legalEntityDetailTypes,
    row: WrittenLegalEntity,
    before: LegalEntityEvent["detail"]["before"] | null,
  ): Promise<void> {
    await addToOutbox(trx, {
      source: entitiesSource,
      detailType: legalEntityDetailTypes[kind],
      detail: {
        id: newId(),
        by: author,
        legalEntity: recordOf(row, await daysOf(trx, row.id)),
        ...(before && { before }),
      },
    } satisfies LegalEntityEvent);
  }

  /**
   * Runs `write` in one transaction, adding its Change to the History and
   * its Event to the outbox in that transaction, as `writeAndAnnounce` does
   * for the platform's Apps (ADR 0044), then, once it commits, drains the
   * outbox to `publisher` (`drainAfterWrite`, which never throws). The Event
   * carries the whole Legal Entity, its Payroll provider and Operations
   * team included, and the Change's `before`, unless it has none. A write
   * that changes nothing announces and drains nothing.
   */
  async function announcing<R>(
    write: (trx: Transaction<DB>) => Promise<Announcing<R>>,
  ): Promise<R> {
    const { result, announced } = await db
      .transaction()
      .execute(async (trx) => {
        const outcome = await write(trx);
        if (!outcome.written) return { ...outcome, announced: false };
        const { change, row } = outcome.written;
        const before = await addChange(trx, change);
        // After the Legal Entity's, so its History reads in order.
        for (const followed of outcome.written.followedBy ?? []) {
          await addChange(trx, followed);
        }
        if (change.kind === "edited" && !before) {
          return { ...outcome, announced: false };
        }
        await announceLegalEntity(trx, eventKinds[change.kind], row, before);
        for (const payGroup of outcome.written.payGroupsAdded ?? []) {
          await addToOutbox(trx, payGroupEventOf("added", author, payGroup));
        }
        return { ...outcome, announced: true };
      });
    if (announced) await drainAfterWrite(db, publisher);
    return result;
  }

  const milestoneSets = createMilestoneSetsData(db, author);
  const payGroupMilestoneSets = createPayGroupMilestoneSetData(db);

  return {
    ...createPayrollProvidersData(db, author, publisher, members),
    ...createPayrollProviderUseData(db),
    ...milestoneSets,
    ...payGroupMilestoneSets,
    ...createWorkingWeeksData(db, author, publisher),
    ...createOperationsTeamsData(db, author, publisher, members),
    ...createPartyHolidaysData(db, author, {
      /**
       * A Legal Entity's day write announces it, whole, as `Legal Entity
       * changed`, with the changed list's `before` (ADR 0082): Time counts
       * its Workers' days by them. A Payroll provider's announce nothing.
       */
      async announce(trx, party, before) {
        if (party.party !== "legalEntity") return false;
        const row = await trx
          .selectFrom("legalEntities")
          .select(writtenColumns)
          .where("id", "=", party.id)
          .executeTakeFirstOrThrow();
        await announceLegalEntity(trx, "changed", row, before);
        return true;
      },
      drain: () => drainAfterWrite(db, publisher),
    }),
    ...createWorkersData(db),
    ...createSupplementaryCyclesData(db, author, publisher),
    ...createOffCyclesData(db, author, publisher),
    ...createSchedulesData(
      db,
      author,
      { ...milestoneSets, ...payGroupMilestoneSets },
      publisher,
    ),

    async searchLegalEntities(
      query,
      {
        belongsTo,
        country,
        archived = false,
        page = 1,
        size = pageSize,
        viewable = "all",
        payrollProviders = [],
      } = {},
    ) {
      const pattern = contains(query);
      const spaceless = contains(query.replace(/\s+/g, ""));
      const matching = withAccounts(db)
        .where("legalEntities.archived", "=", archived)
        .where((eb) =>
          eb.or([
            legalEntityViewable(viewable),
            legalEntityRunBy(payrollProviders),
          ]),
        )
        .$if(belongsTo === "internal", (qb) =>
          qb.where("legalEntities.accountId", "is", null),
        )
        .$if(belongsTo !== undefined && belongsTo !== "internal", (qb) =>
          qb.where(
            viewable === "all" || viewable.includes(belongsTo!)
              ? legalEntityViewable([belongsTo!])
              : (eb) => eb("legalEntities.accountId", "=", belongsTo!),
          ),
        )
        .$if(country !== undefined, (qb) =>
          qb.where("legalEntities.country", "=", country!),
        )
        .$if(pattern !== undefined, (qb) =>
          qb.where((eb) =>
            eb.or([
              eb("legalEntities.legalName", "ilike", pattern!),
              eb("legalEntities.registrationNumber", "ilike", pattern!),
              ...(spaceless === undefined
                ? []
                : [
                    eb(
                      sql<string>`replace(legal_entities.registration_number, ' ', '')`,
                      "ilike",
                      spaceless,
                    ),
                  ]),
            ]),
          ),
        );
      const { paged, limit, offset } = await pageOfMatches(matching, {
        page,
        size,
      });
      const rows = await selectShown(matching)
        .select((eb) =>
          (viewable === "all"
            ? eb.lit(false)
            : eb.and([
                eb("legalEntities.accountId", "is", null),
                legalEntityViewable(viewable),
              ])
          ).as("employerOfRecord"),
        )
        .orderBy("legalEntities.legalName")
        .orderBy("legalEntities.id")
        .limit(limit)
        .offset(offset)
        .execute();
      return {
        legalEntities: rows.map(({ employerOfRecord, ...row }) => ({
          ...legalEntityOf(row),
          employerOfRecord: Boolean(employerOfRecord),
        })),
        ...paged,
      };
    },

    async viewableAccounts(asker) {
      return asker.listViewable("account", listCache(db), {
        relation: "can_view_legal_entities",
      });
    },

    async memberPayrollProviders(asker) {
      const listed = await asker.listViewable(
        "payroll_provider",
        listCache(db),
        { relation: "can_view_legal_entities" },
      );
      return listed === "all" ? [] : payrollProvidersConfirmed(asker, listed);
    },

    async listAccounts(viewable = "all") {
      return db
        .selectFrom("accountCopies")
        .select(["id", "name", "archived"])
        .$if(viewable !== "all", (qb) =>
          qb.where("id", "=", sql<string>`any(${viewable}::text[])`),
        )
        .orderBy("name")
        .orderBy("id")
        .execute();
    },

    async findLegalEntity(id) {
      if (id === undefined || !ulid.test(id)) return undefined;
      return findLegalEntityIn(db, id);
    },

    async addLegalEntity({ belongsTo, firstPayGroup, ...input }) {
      const accountId = belongsTo === "internal" ? null : belongsTo;
      return refusingTakenNumber(db, input, undefined, () =>
        announcing(async (trx): Promise<Announcing<AddLegalEntityResult>> => {
          if (accountId !== null) {
            const account = await trx
              .selectFrom("accountCopies")
              .select("archived")
              .where("id", "=", accountId)
              .executeTakeFirst();
            if (!account) {
              return {
                result: { ok: false, failure: "accountUnavailable" },
              };
            }
            if (account.archived) {
              return { result: { ok: false, failure: "accountArchived" } };
            }
          }
          const refused = await refuseNewPayrollProvider(
            trx,
            input.payrollProviderId,
          );
          if (refused) return { result: { ok: false, failure: refused } };
          const refusedOwn = await refuseNewPayrollProvider(
            trx,
            firstPayGroup.payrollProviderId,
          );
          if (refusedOwn) {
            return {
              result: { ok: false, failure: refusedOwn, of: "firstPayGroup" },
            };
          }
          const refusedTeam = await refuseNewOperationsTeam(
            trx,
            input.operationsTeamId,
          );
          if (refusedTeam) {
            return { result: { ok: false, failure: refusedTeam } };
          }
          const refusedSet = await refuseNewMilestoneSet(
            trx,
            firstPayGroup.milestoneSetId,
            {
              frequency: firstPayGroup.frequency,
              kind: milestoneSetKindOf(accountId),
            },
          );
          if (refusedSet) {
            return { result: { ok: false, failure: refusedSet } };
          }
          const row = await trx
            .insertInto("legalEntities")
            .values({
              id: newId(),
              ...input,
              accountId,
              createdBy: author,
              updatedBy: author,
            })
            .returning(writtenColumns)
            .executeTakeFirstOrThrow();
          const { added, row: payGroupRow } = await insertPayGroup(
            trx,
            row.id,
            firstPayGroup,
          );
          return {
            result: {
              ok: true,
              value: (await findLegalEntityIn(trx, row.id))!,
            },
            written: {
              row,
              change: {
                record: "legal-entity",
                kind: "added",
                by: author,
                before: null,
                // Whom it belongs to, as the Account's id or `internal`.
                after: { ...changeFieldsOf(row), belongsTo },
              },
              followedBy: [added],
              payGroupsAdded: [payGroupRow],
            },
          };
        }),
      );
    },

    async editLegalEntity(id, input) {
      return refusingTakenNumber(db, input, id, () =>
        announcing(async (trx): Promise<Announcing<EditLegalEntityResult>> => {
          const current = await trx
            .selectFrom("legalEntities")
            .select(editedColumns)
            .where("id", "=", id)
            // Locked, so an Archive waits for the save, and the save for it.
            .forUpdate()
            .executeTakeFirst();
          if (!current) {
            return { result: { ok: false, failure: "notFound" } };
          }
          if (current.archived) {
            return { result: { ok: false, failure: "archived" } };
          }
          const refused = await refuseNewPayrollProvider(
            trx,
            input.payrollProviderId,
            current.payrollProviderId,
          );
          if (refused) return { result: { ok: false, failure: refused } };
          const refusedTeam = await refuseNewOperationsTeam(
            trx,
            input.operationsTeamId,
            current.operationsTeamId,
          );
          if (refusedTeam) {
            return { result: { ok: false, failure: refusedTeam } };
          }
          if (
            current.legalName === input.legalName &&
            current.country === input.country &&
            current.region === input.region &&
            current.registrationNumber === input.registrationNumber &&
            current.payrollProviderId === input.payrollProviderId &&
            current.operationsTeamId === input.operationsTeamId
          ) {
            return {
              result: { ok: true, value: (await findLegalEntityIn(trx, id))! },
            };
          }
          const row = await trx
            .updateTable("legalEntities")
            .set({ ...input, ...updatedByAuthor })
            .where("id", "=", id)
            .returning(writtenColumns)
            .executeTakeFirstOrThrow();
          return {
            result: { ok: true, value: (await findLegalEntityIn(trx, id))! },
            written: {
              row,
              change: {
                record: "legal-entity",
                kind: "edited",
                by: author,
                before: current,
                after: changeFieldsOf(row),
              },
            },
          };
        }),
      );
    },

    async archiveLegalEntity(id) {
      return setArchived(id, true);
    },

    async restoreLegalEntity(id) {
      return setArchived(id, false);
    },

    async listPayGroups(legalEntityId) {
      if (legalEntityId === undefined || !ulid.test(legalEntityId)) return [];
      const rows = await db
        .selectFrom("payGroups")
        .select(payGroupColumns)
        .where("legalEntityId", "=", legalEntityId)
        .orderBy("archived")
        .orderBy(sql`lower(name)`)
        .orderBy("id")
        .execute();
      return rows.map(payGroupOf);
    },

    async findPayGroup(legalEntityId, payGroupId) {
      if (
        legalEntityId === undefined ||
        payGroupId === undefined ||
        !ulid.test(legalEntityId) ||
        !ulid.test(payGroupId)
      ) {
        return undefined;
      }
      const row = await db
        .selectFrom("payGroups")
        .select(payGroupColumns)
        .where("id", "=", payGroupId)
        .where("legalEntityId", "=", legalEntityId)
        .executeTakeFirst();
      return row && payGroupOf(row);
    },

    async addPayGroup(legalEntityId, input) {
      return savingPayGroup(
        legalEntityId,
        input.name,
        undefined,
        async (trx, announce) => {
          const refused = await refuseNewPayrollProvider(
            trx,
            input.payrollProviderId,
          );
          if (refused) return { ok: false, failure: refused };
          const refusedSet = await refuseNewMilestoneSet(
            trx,
            input.milestoneSetId,
            {
              frequency: input.frequency,
              kind: await milestoneSetKindIn(trx, legalEntityId),
            },
          );
          if (refusedSet) return { ok: false, failure: refusedSet };
          const { payGroup, added, row } = await insertPayGroup(
            trx,
            legalEntityId,
            input,
          );
          await addChange(trx, added);
          await announce(payGroupEventOf("added", author, row));
          return { ok: true, value: payGroup };
        },
      );
    },

    async editPayGroup(
      legalEntityId,
      payGroupId,
      { name, payrollProviderId, milestoneSetId: chosenSet, ...structure },
    ) {
      if (!ulid.test(payGroupId)) return { ok: false, failure: "notFound" };
      return savingPayGroup(
        legalEntityId,
        name,
        payGroupId,
        async (trx, announce) => {
          const current = await trx
            .selectFrom("payGroups")
            .select([...payGroupColumns, "version"])
            .where("id", "=", payGroupId)
            .where("legalEntityId", "=", legalEntityId)
            .forUpdate()
            .executeTakeFirst();
          if (!current) return { ok: false, failure: "notFound" };
          const refused = await refuseNewPayrollProvider(
            trx,
            payrollProviderId,
            current.payrollProviderId,
          );
          if (refused) return { ok: false, failure: refused };
          // A set is of one Pay frequency, so a new one leaves the set it
          // named, for the default, unless it names one of the new one.
          const milestoneSetId =
            structure.frequency !== current.frequency &&
            chosenSet === current.milestoneSetId
              ? null
              : chosenSet;
          const refusedSet = await refuseNewMilestoneSet(
            trx,
            milestoneSetId,
            {
              frequency: structure.frequency,
              kind: await milestoneSetKindIn(trx, legalEntityId),
            },
            current.milestoneSetId,
          );
          if (refusedSet) return { ok: false, failure: refusedSet };
          const before = payGroupOf(current);
          // Built as a row reads, so it compares field for field.
          const edited = payGroupOf({
            ...current,
            name,
            ...payDateStructureColumnsOf(structure),
            payrollProviderId,
            milestoneSetId,
          });
          if (JSON.stringify(edited) === JSON.stringify(before)) {
            return { ok: true, value: before };
          }
          // Last, as a refused save still commits what it's written.
          const fixed = await applyStructureChange(
            trx,
            author,
            regularCycleOf(payGroupId),
            current,
            structure,
          );
          if (fixed) return { ok: false, failure: fixed };
          const row = await trx
            .updateTable("payGroups")
            .set({
              name,
              ...payDateStructureColumnsOf(structure),
              payrollProviderId,
              milestoneSetId,
              ...updatedByAuthor,
            })
            .where("id", "=", payGroupId)
            .returning(writtenPayGroupColumns)
            .executeTakeFirstOrThrow();
          const payGroup = payGroupOf(row);
          const changed = await addChange(trx, {
            record: "pay-group",
            kind: "edited",
            by: author,
            before: payGroupChangeFields({
              ...before,
              version: current.version,
              milestoneSet: await milestoneSetChangeValue(
                trx,
                current.milestoneSetId,
              ),
            }),
            after: payGroupChangeFields({
              ...payGroup,
              version: row.version,
              milestoneSet: await milestoneSetChangeValue(trx, milestoneSetId),
            }),
          });
          await announce(payGroupEventOf("changed", author, row, changed));
          return { ok: true, value: payGroup };
        },
      );
    },

    async findPayGroupStructure(payGroupId) {
      if (!ulid.test(payGroupId)) return { fixed: false, drafts: 0 };
      return payGroupStructureOf(db, payGroupId);
    },

    async archivePayGroup(legalEntityId, payGroupId) {
      return setPayGroupArchived(legalEntityId, payGroupId, true);
    },

    async restorePayGroup(legalEntityId, payGroupId) {
      return setPayGroupArchived(legalEntityId, payGroupId, false);
    },

    async listChanges(id, { page, size } = {}) {
      // A Pay group never moves, nor does a cycle, so their History is
      // always this one's.
      const [payGroups, cycles] = await Promise.all([
        db
          .selectFrom("payGroups")
          .select("id")
          .where("legalEntityId", "=", id)
          .execute(),
        db
          .selectFrom("supplementaryCycles")
          .innerJoin(
            "payGroups",
            "payGroups.id",
            "supplementaryCycles.payGroupId",
          )
          .select("supplementaryCycles.id")
          .where("payGroups.legalEntityId", "=", id)
          .execute(),
      ]);
      return readHistory(db, {
        records: [
          { record: "legal-entity", id },
          ...payGroups.map(({ id }) => ({ record: "pay-group", id })),
          ...cycles.map(({ id }) => ({ record: "supplementary-cycle", id })),
        ],
        page,
        size,
      });
    },
  };

  /**
   * Inserts a Pay group to the Legal Entity `legalEntityId`, by the User, in
   * `trx`, giving it, its Added Change and the row it wrote, for the caller
   * to record and announce.
   */
  async function insertPayGroup(
    trx: Transaction<DB>,
    legalEntityId: string,
    { name, payrollProviderId, milestoneSetId, ...structure }: PayGroupInput,
  ) {
    const row = await trx
      .insertInto("payGroups")
      .values({
        id: newId(),
        legalEntityId,
        name,
        ...payDateStructureColumnsOf(structure),
        payrollProviderId,
        milestoneSetId,
        createdBy: author,
        updatedBy: author,
      })
      .returning(writtenPayGroupColumns)
      .executeTakeFirstOrThrow();
    const payGroup = payGroupOf(row);
    const added: NewChange = {
      record: "pay-group",
      kind: "added",
      by: author,
      before: null,
      after: payGroupChangeFields({
        ...payGroup,
        version: row.version,
        milestoneSet: await milestoneSetChangeValue(trx, milestoneSetId),
      }),
    };
    return { payGroup, added, row };
  }

  /**
   * Runs `write` in one transaction, in which it adds each Pay group Event
   * it gives `announce` to the outbox (ADR 0044), then, once it commits,
   * drains the outbox to `publisher` if it announced anything. A write that
   * changes nothing, or is refused, announces nothing, and one that rolls
   * back takes its Events with it.
   */
  async function announcingPayGroup<R>(
    write: (
      trx: Transaction<DB>,
      announce: (event: PayGroupEvent) => Promise<void>,
    ) => Promise<R>,
  ): Promise<R> {
    let announced = false;
    const result = await db.transaction().execute((trx) =>
      write(trx, async (event) => {
        await addToOutbox(trx, event);
        announced = true;
      }),
    );
    if (announced) await drainAfterWrite(db, publisher);
    return result;
  }

  /**
   * Runs `save`, an add or an edit of the Legal Entity `legalEntityId`'s
   * Pay group `editedPayGroupId` (none for an add) to `name`, in one
   * transaction, once it's locked the Legal Entity's row
   * (`lockOpenLegalEntity`), refusing an unknown or Archived Legal Entity.
   * Refused as `nameTaken`, naming the holder, if the unique index finds
   * another of its Pay groups than `editedPayGroupId`, the one being
   * edited, with the name. `save` announces what it writes with `announce`
   * (`announcingPayGroup`).
   */
  async function savingPayGroup(
    legalEntityId: string,
    name: string,
    editedPayGroupId: string | undefined,
    save: (
      trx: Transaction<DB>,
      announce: (event: PayGroupEvent) => Promise<void>,
    ) => Promise<SavePayGroupResult>,
  ): Promise<SavePayGroupResult> {
    if (!ulid.test(legalEntityId)) return { ok: false, failure: "notFound" };
    try {
      return await announcingPayGroup(async (trx, announce) => {
        const refused = await lockOpenLegalEntity(trx, legalEntityId);
        if (refused) return { ok: false, failure: refused };
        return save(trx, announce);
      });
    } catch (error) {
      if (!isUniqueClash(error, "pay_groups_name_key")) throw error;
      return {
        ok: false,
        failure: "nameTaken",
        holder: await db
          .selectFrom("payGroups")
          .select(["name", "archived"])
          .where("legalEntityId", "=", legalEntityId)
          .$if(editedPayGroupId !== undefined, (qb) =>
            qb.where("id", "<>", editedPayGroupId!),
          )
          .where(sql`lower(name)`, "=", sql`lower(${name})`)
          .executeTakeFirstOrThrow(),
      };
    }
  }

  /**
   * Archives or restores the Legal Entity `legalEntityId`'s Pay group
   * `payGroupId`, writing it and its Change only if that changes it, and
   * Archiving it only if another of the Legal Entity's Pay groups stays
   * open, and announcing it (`announcingPayGroup`) only if it writes it.
   */
  async function setPayGroupArchived<A extends boolean>(
    legalEntityId: string,
    payGroupId: string,
    archived: A,
  ): Promise<A extends true ? ArchivePayGroupResult : RestorePayGroupResult>;
  async function setPayGroupArchived(
    legalEntityId: string,
    payGroupId: string,
    archived: boolean,
  ): Promise<ArchivePayGroupResult> {
    if (!ulid.test(legalEntityId) || !ulid.test(payGroupId)) {
      return { ok: false, failure: "notFound" };
    }
    return announcingPayGroup(async (trx, announce) => {
      // Locked, so Archives of its Pay groups, and its own Archive, wait
      // for each other: each sees the Pay groups the one before left open.
      const refused = await lockOpenLegalEntity(trx, legalEntityId);
      if (refused) return { ok: false, failure: refused };
      const current = await trx
        .selectFrom("payGroups")
        .select(["id", "version", "archived"])
        .where("id", "=", payGroupId)
        .where("legalEntityId", "=", legalEntityId)
        .executeTakeFirst();
      if (!current) return { ok: false, failure: "notFound" };
      if (current.archived !== archived) {
        if (archived && !(await anotherOpen(trx, legalEntityId, payGroupId))) {
          return { ok: false, failure: "lastOpenPayGroup" };
        }
        if (archived) await discardDraftsOnArchive(trx, author, [payGroupId]);
        const row = await trx
          .updateTable("payGroups")
          .set({ archived, ...updatedByAuthor })
          .where("id", "=", payGroupId)
          .returning(writtenPayGroupColumns)
          .executeTakeFirstOrThrow();
        const kind = archived ? "archived" : "restored";
        const changed = await addChange(trx, {
          record: "pay-group",
          kind,
          by: author,
          before: current,
          after: { id: payGroupId, version: row.version, archived },
        });
        await announce(payGroupEventOf(kind, author, row, changed));
      }
      const row = await trx
        .selectFrom("payGroups")
        .select(payGroupColumns)
        .where("id", "=", payGroupId)
        .executeTakeFirstOrThrow();
      return { ok: true, value: payGroupOf(row) };
    });
  }

  /**
   * Archives or restores the Legal Entity with `id`, writing it and its
   * Change only if that changes it.
   */
  async function setArchived(
    id: string,
    archived: boolean,
  ): Promise<Result<LegalEntity, "notFound">> {
    if (!ulid.test(id)) return { ok: false, failure: "notFound" };
    return announcing(
      async (trx): Promise<Announcing<Result<LegalEntity, "notFound">>> => {
        const current = await trx
          .selectFrom("legalEntities")
          .select(["id", "version", "archived"])
          .where("id", "=", id)
          .forUpdate()
          .executeTakeFirst();
        if (!current) return { result: { ok: false, failure: "notFound" } };
        if (current.archived === archived) {
          return {
            result: { ok: true, value: (await findLegalEntityIn(trx, id))! },
          };
        }
        if (archived) {
          const payGroups = await trx
            .selectFrom("payGroups")
            .select("id")
            .where("legalEntityId", "=", id)
            .execute();
          await discardDraftsOnArchive(
            trx,
            author,
            payGroups.map(({ id }) => id),
            { legalEntity: true },
          );
        }
        const row = await trx
          .updateTable("legalEntities")
          .set({ archived, ...updatedByAuthor })
          .where("id", "=", id)
          .returning(writtenColumns)
          .executeTakeFirstOrThrow();
        return {
          result: { ok: true, value: (await findLegalEntityIn(trx, id))! },
          written: {
            row,
            change: {
              record: "legal-entity",
              kind: archived ? "archived" : "restored",
              by: author,
              before: current,
              after: { id, version: row.version, archived: row.archived },
            },
          },
        };
      },
    );
  }
}

/** A Legal Entity as a write leaves it: what its Event carries. */
export const writtenColumns = [
  "id",
  "legalName",
  "country",
  "region",
  "registrationNumber",
  "accountId",
  "payrollProviderId",
  "operationsTeamId",
  "archived",
  "version",
  "updatedAt",
  "updatedBy",
] as const;

/** The row a write returns. */
type WrittenLegalEntity = Pick<
  Selectable<LegalEntities>,
  (typeof writtenColumns)[number]
>;

/**
 * What a write did: `result` for its caller and, for a real change, the
 * Legal Entity as it left it (`row`) and the Change it makes to its
 * History, for `announcing` to record and announce, then the Changes it
 * makes to other records' Histories (`followedBy`), such as its first Pay
 * group's, which `announcing` records after it, and the Pay groups it adds
 * (`payGroupsAdded`), such as its first, whose `Pay group added` it
 * announces after the Legal Entity's.
 */
interface Announcing<R> {
  result: R;
  written?: {
    row: WrittenLegalEntity;
    change: NewChange & { kind: keyof typeof eventKinds };
    followedBy?: NewChange[];
    payGroupsAdded?: WrittenPayGroup[];
  };
}

/** The Event that announces each kind of Change a Legal Entity has. */
const eventKinds = {
  added: "added",
  edited: "changed",
  archived: "archived",
  restored: "restored",
} as const satisfies Partial<
  Record<NewChange["kind"], keyof typeof legalEntityDetailTypes>
>;

/** A Legal Entity's Closures and Worked Holidays, as its Events carry them. */
type LegalEntityDays = Pick<LegalEntityRecord, "closures" | "workedHolidays">;

/**
 * The Closures and Worked Holidays of the Legal Entities `ids`, each by
 * date, in `db`, by Legal Entity id: none for one that has none.
 */
export async function legalEntityDaysIn(
  db: Kysely<DB>,
  ids: readonly string[],
): Promise<(id: string) => Required<LegalEntityDays>> {
  if (ids.length === 0) return () => ({ closures: [], workedHolidays: [] });
  const [closures, workedHolidays] = await Promise.all([
    db
      .selectFrom("closures")
      .select(["legalEntityId", "date", "name"])
      .where("legalEntityId", "in", ids)
      .orderBy("date")
      .execute(),
    db
      .selectFrom("workedHolidays")
      .select(["legalEntityId", "date"])
      .where("legalEntityId", "in", ids)
      .orderBy("date")
      .execute(),
  ]);
  return (id) => ({
    closures: closures
      .filter(({ legalEntityId }) => legalEntityId === id)
      .map(({ date, name }) => ({ date, name })),
    workedHolidays: workedHolidays
      .filter(({ legalEntityId }) => legalEntityId === id)
      .map(({ date }) => ({ date })),
  });
}

/** The Closures and Worked Holidays of the Legal Entity `id`, in `db`. */
async function daysOf(db: Kysely<DB>, id: string) {
  return (await legalEntityDaysIn(db, [id]))(id);
}

/**
 * A Legal Entity as its Events carry it, with its Closures and Worked
 * Holidays (`days`, ADR 0082), its Operations team and its Payroll
 * provider, which Track keeps.
 */
export function recordOf(
  {
    id,
    legalName,
    country,
    region,
    registrationNumber,
    accountId,
    operationsTeamId,
    payrollProviderId,
    archived,
    version,
    updatedAt,
    updatedBy,
  }: WrittenLegalEntity,
  { closures, workedHolidays }: Required<LegalEntityDays>,
): LegalEntityRecord {
  return {
    id,
    legalName,
    country,
    region,
    registrationNumber,
    accountId,
    closures,
    workedHolidays,
    operationsTeamId,
    payrollProviderId,
    archived,
    version,
    updatedAt: updatedAt.toISOString(),
    updatedBy,
  };
}

/**
 * The fields of a written Legal Entity its Changes compare, its Payroll
 * provider and Operations team by id: never whom it belongs to, which an Added Change records
 * as `belongsTo` and nothing changes.
 */
function changeFieldsOf(row: WrittenLegalEntity) {
  const {
    id,
    version,
    legalName,
    country,
    region,
    registrationNumber,
    payrollProviderId,
    operationsTeamId,
    archived,
  } = row;
  return {
    id,
    version,
    legalName,
    country,
    region,
    registrationNumber,
    payrollProviderId,
    operationsTeamId,
    archived,
  };
}

/** The columns an edit's Change compares, before and after. */
const editedColumns = [
  "id",
  "version",
  "legalName",
  "country",
  "region",
  "registrationNumber",
  "payrollProviderId",
  "operationsTeamId",
  "archived",
] as const;

/** The Legal Entity with `id`, as the pages show it, read in `db`. */
async function findLegalEntityIn(db: Kysely<DB>, id: string) {
  const row = await selectShown(withAccounts(db))
    .where("legalEntities.id", "=", id)
    .executeTakeFirst();
  return row && legalEntityOf(row);
}

/**
 * Locks the Legal Entity `legalEntityId`'s row in `trx`, for a write to one
 * of its Pay groups, so the write and the Legal Entity's Archive, and other
 * such writes, wait for each other. Says why the write is refused: the
 * Legal Entity is unknown (`notFound`) or Archived (`archived`); `undefined`
 * if it's open.
 */
async function lockOpenLegalEntity(
  trx: Transaction<DB>,
  legalEntityId: string,
): Promise<"notFound" | "archived" | undefined> {
  const legalEntity = await trx
    .selectFrom("legalEntities")
    .select("archived")
    .where("id", "=", legalEntityId)
    .forUpdate()
    .executeTakeFirst();
  if (!legalEntity) return "notFound";
  return legalEntity.archived ? "archived" : undefined;
}

/**
 * The kind of Milestone set the Legal Entity `legalEntityId`'s Pay groups
 * use, read in `db`: it never moves, so neither does its kind.
 */
async function milestoneSetKindIn(db: Kysely<DB>, legalEntityId: string) {
  const { accountId } = await db
    .selectFrom("legalEntities")
    .select("accountId")
    .where("id", "=", legalEntityId)
    .executeTakeFirstOrThrow();
  return milestoneSetKindOf(accountId);
}

/**
 * Whether the Legal Entity `legalEntityId` has an open Pay group other than
 * `payGroupId`, read in `db`.
 */
async function anotherOpen(
  db: Kysely<DB>,
  legalEntityId: string,
  payGroupId: string,
) {
  const other = await db
    .selectFrom("payGroups")
    .select("id")
    .where("legalEntityId", "=", legalEntityId)
    .where("archived", "=", false)
    .where("id", "<>", payGroupId)
    .executeTakeFirst();
  return other !== undefined;
}

/**
 * A registration number, or the column holding one, as the unique index
 * compares it.
 */
const comparable = (number: string | RawBuilder<string | null>) =>
  sql<string>`lower(replace(${number}, ' ', ''))`;

/**
 * The Legal Entity, Archived or not, holding the registration number in the
 * Country, ignoring case and spaces, as the unique index finds it: another
 * than `self`, the one being edited, if given.
 */
async function registrationHolder(
  db: Kysely<DB>,
  { country, registrationNumber }: LegalEntityEdit,
  self?: string,
): Promise<RegistrationHolder> {
  return db
    .selectFrom("legalEntities")
    .select(["legalName", "archived"])
    .where("country", "=", country)
    .$if(self !== undefined, (qb) => qb.where("id", "<>", self!))
    .where(
      comparable(sql.ref("registrationNumber")),
      "=",
      comparable(registrationNumber ?? ""),
    )
    .executeTakeFirstOrThrow();
}

/**
 * Runs `write`, an add or an edit of `self` (none for an add) to `input`'s
 * Country and registration number, refusing it as
 * `registrationNumberTaken`, naming the holder, if the unique index finds
 * another Legal Entity holding them.
 */
async function refusingTakenNumber<R>(
  db: Kysely<DB>,
  input: LegalEntityEdit,
  self: string | undefined,
  write: () => Promise<R>,
): Promise<R | RegistrationNumberTaken> {
  try {
    return await write();
  } catch (error) {
    if (!isUniqueClash(error, "legal_entities_registration_number_key")) {
      throw error;
    }
    return {
      ok: false,
      failure: "registrationNumberTaken",
      holder: await registrationHolder(db, input, self),
    };
  }
}

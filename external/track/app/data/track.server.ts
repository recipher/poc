// Track's data (the seam every loader, action and Tool reads and writes
// through): `createTrackData`, for one request's User, set on
// `trackDataContext` by the root's middleware. What a User may see is
// decided here, asked of FGA through the request's asker, by the rules of
// `pay-run-visibility.server.ts`.
import type { Author } from "@poc/db";
import type { Asker } from "@poc/fga";
import {
  type RecordChange,
  type RecordChangesPage,
  readHistory,
} from "@poc/history";
import type { TrackEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import { type Kysely, sql } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import { pageOfList } from "../lib/list-page.ts";
import type { PayRunFilters } from "../lib/pay-run-filters.ts";
import type { ProgressFilters } from "../lib/pay-run-views.ts";
import { partiesOf, type Party } from "../lib/parties.ts";
import {
  isActive,
  isOverdue,
  type MilestoneState,
  type PayRunStatus,
  todayUtc,
} from "../lib/pay-runs.ts";
import type { PayRunsProgress } from "../lib/pay-run-progress.ts";
import { type MilestoneMove, moveMilestone } from "./milestone-moves.server.ts";
import {
  type AddedNote,
  addNote,
  listNotes,
  type PayRunNote,
} from "./pay-run-notes.server.ts";
import {
  payRunMilestoneRecord,
  payRunRecord,
} from "./pay-run-history.server.ts";
import {
  hasVersions,
  listVersions,
  type PayRunVersion,
  type PayRunVersionListing,
  readVersion,
  supersededBy,
} from "./pay-run-versions.server.ts";
import { progressOfAll } from "./pay-runs-progress.server.ts";
import { byId, byName, byPayDate, distinct } from "./ordering.server.ts";
import {
  listingOf,
  liveMilestones,
  type MilestoneRow,
  type Named,
  namedOf,
  partyNamesOf,
  type PayRunListing,
  type PayRunRow,
  payRunRows,
} from "./pay-run-listings.server.ts";
import {
  mayManagePayRunAs,
  legalEntityOf,
  employedAccounts,
  listedFor,
  ofAccount,
  payGroupSeenBy,
  payRunSeenBy,
  type Viewer,
  viewerOf,
  withheld,
} from "./pay-run-visibility.server.ts";

export type {
  AddedNote,
  MilestoneMove,
  Named,
  PayRunListing,
  PayRunNote,
  PayRunVersion,
  PayRunVersionListing,
};

/**
 * Which Pay runs a list shows: the active, anything but Completed, by Pay
 * date ascending, the historical, by Pay date descending, or all of them,
 * the active then the historical, as a Pay group's page lists them.
 */
export type PayRunView = "active" | "historical" | "all";

/** A Pay group as the Pay groups list shows it. */
export interface PayGroupListing extends Named {
  /** Whether Track's Copy says it's Archived. */
  archived: boolean;
  /** Its Pay frequency, Entities' value, or `null` while not known. */
  frequency: string | null;
  /** Its Legal Entity, or `null` while Track's Copies don't say which. */
  legalEntity: Named | null;
  /** Its Legal Entity's Account, or `null` when Internal or not known. */
  account: Named | null;
  /** The status of its Pay run with the latest Pay date. */
  latestStatus: PayRunStatus;
}

/** What the Pay groups list asks for: every filter is optional. */
export interface PayGroupSearch {
  /** Part of the Pay group's or its Legal Entity's name, any case. */
  query?: string;
  /**
   * Entities' id of the Account whose Pay groups to list, its Employer of
   * record's that pay its Workers included.
   */
  accountId?: string;
  /** Entities' id of the Legal Entity whose Pay groups to list. */
  legalEntityId?: string;
  /** Whether to list Archived Pay groups too. */
  archived?: boolean;
}

/**
 * The Pay groups list: the Pay groups matching the search, by name, and
 * the Accounts and Legal Entities its dropdowns offer, by name: those of
 * every Pay group it would list unfiltered.
 */
export interface PayGroupList {
  payGroups: PayGroupListing[];
  accounts: Named[];
  legalEntities: Named[];
}

/** A Pay group as its page shows it: with every one of its Pay runs. */
export interface PayGroup extends Omit<PayGroupListing, "latestStatus"> {
  /** Its Pay runs of every Cycle, active ones first, as `all` orders them. */
  payRuns: PayRunListing[];
  /** Whether they may open its Account, if any, so whether it links there. */
  accountViewable: boolean;
}

/** What a list of Pay runs can be filtered by, each by name. */
export interface PayRunFilterOptions {
  /** Whether the User may see any Pay run at all, active or historical. */
  held: boolean;
  accounts: Named[];
  legalEntities: Named[];
  operationsTeams: Named[];
  payrollProviders: Named[];
}

/** One Milestone of a Pay run, in order. */
export interface PayRunMilestone {
  id: string;
  position: number;
  name: string;
  side: string;
  role: string | null;
  plannedDate: string;
  /** Its Parties, in order, or `null` while Track doesn't know them. */
  parties: Party[] | null;
  state: MilestoneState;
  /** Open and planned before today's UTC date. */
  overdue: boolean;
  /** When it was Completed, an ISO time, while it is. */
  completedAt: string | null;
  /**
   * Why it's Blocked or Skipped, while it is: `null` to anyone who
   * doesn't manage the Pay run.
   */
  reason: string | null;
  /** Who Completed it, while it is: `null` likewise. */
  completedBy: Author | null;
}

/** One Change of a Pay run's History, labelled with its Milestone's name. */
export interface PayRunChange extends RecordChange {
  /** Its Milestone's name, for a Milestone's Change. */
  subject?: string;
  /**
   * For a supersession's Change, the number of the Schedule version it
   * superseded, whose Superseded snapshot it links to.
   */
  superseded?: number;
}

/** A page of a Pay run's History and its Milestones'. */
export interface PayRunChangesPage extends Omit<RecordChangesPage, "changes"> {
  changes: PayRunChange[];
}

/** A Pay run as its page shows it. */
export interface PayRun extends PayRunListing {
  /** The Schedule version it holds now: Entities' id and its `number`. */
  scheduleId: string;
  scheduleNumber: number;
  /** Its Pay period, `null` for an Off-cycle. */
  periodFirstDay: string | null;
  periodLastDay: string | null;
  /** Its live Milestones, in order. */
  milestones: PayRunMilestone[];
  /** Whether Track keeps a Superseded snapshot of it, for its Versions tab. */
  superseded: boolean;
  /**
   * Whether its Milestones are locked, since its Off-cycle is Archived:
   * none moves until Entities Restores it.
   */
  locked: boolean;
  /**
   * Whether the User manages its Legal Entity (ADR 0127), so moves its
   * Milestones, adds Notes, and sees reasons, Authors, Notes and History.
   */
  manages: boolean;
  /** Whether they may open its Account, if any, so whether it links there. */
  accountViewable: boolean;
}

export interface TrackData {
  /**
   * The Pay runs the User may see in `view` (active by default): every one
   * for an Administrator, else those of their Accounts' Legal Entities,
   * their EOR workers' Pay groups and the Legal Entities their Payroll teams
   * operate (`listedFor`), narrowed by every filter
   * given (`PayRunFilters`). Active ones come by Pay date ascending,
   * historical ones descending, then by id.
   */
  listPayRuns(
    options?: { view?: PayRunView } & PayRunFilters,
  ): Promise<PayRunListing[]>;
  /**
   * The current Pay runs of those `listPayRuns` lists, grouped by how much
   * they need a look, with their Milestones, a page at a time, what's said
   * of every page and what the User can filter them by. No one gets
   * a reason or an Author from it, whoever manages them.
   */
  readPayRunsProgress(
    options?: { page?: number } & ProgressFilters,
  ): Promise<PayRunsProgress>;
  /**
   * What the User's Pay runs list can be filtered by: the Accounts, Legal
   * Entities, effective Operations teams and effective Payroll providers of
   * the Pay runs they may see, active and historical, each once, by name:
   * an Account whose Employer of record's they are, too.
   * None for anyone who sees no Pay run, so it says nothing of others'.
   */
  listPayRunFilterOptions(): Promise<PayRunFilterOptions>;
  /**
   * The Pay groups Track holds a Pay run of that match `search`, as the
   * Pay groups list shows them, of those the User may see, as
   * `listPayRuns` sees them. Archived ones only when `search.archived`.
   */
  listPayGroups(search?: PayGroupSearch): Promise<PayGroupList>;
  /**
   * The Pay group `id` with all its Pay runs, or `undefined` when Track
   * holds no Pay run of it or the User may not see it.
   */
  readPayGroup(id: string): Promise<PayGroup | undefined>;
  /**
   * The Pay run `id`, with its live Milestones in order, or `undefined`
   * when Track holds none or the User may not see it.
   */
  readPayRun(id: string): Promise<PayRun | undefined>;
  /**
   * The id of the Pay run that holds the Schedule `scheduleId`, as an App
   * that knows the Schedule but not the Pay run links to it, or
   * `undefined` when Track holds none or the User may not see it, as for
   * `readPayRun`.
   */
  findScheduledPayRun(scheduleId: string): Promise<string | undefined>;
  /**
   * Page `page` of the History of the Pay run `id` and every one of its
   * Milestones, as one, newest first, or `undefined` when the User
   * doesn't manage it: no one else sees History.
   */
  readPayRunHistory(
    id: string,
    options?: { page?: number },
  ): Promise<PayRunChangesPage | undefined>;
  /**
   * The Superseded snapshots of the Pay run `id`, newest first, or
   * `undefined` when Track holds none or the User may not see it.
   */
  listPayRunVersions(id: string): Promise<PayRunVersionListing[] | undefined>;
  /**
   * The Superseded snapshot of the Pay run `id` at Schedule version
   * `number`, or `undefined` when Track keeps none or the User may not see
   * it.
   */
  readPayRunVersion(
    id: string,
    number: number,
  ): Promise<PayRunVersion | undefined>;
  /**
   * Moves the Pay run `payRunId`'s live Milestone `milestoneId` to
   * `state`, last write winning, as only whoever manages it may, asked of
   * FGA live. Blocked and Skipped need a `reason`, trimmed, of at most
   * `reasonMaxLength` characters; any other state ignores it and clears
   * the one held. Completed stamps the time and the User; leaving it
   * clears them. Each move adds an `edited` Change on the Milestone; a
   * move that changes nothing adds none, and one to the state it's in
   * with a new reason edits only the reason. While the Pay run's Off-cycle
   * is Archived, every move is refused, `offCycleArchived`.
   */
  moveMilestone(
    payRunId: string,
    milestoneId: string,
    move: { state: MilestoneState; reason?: string },
  ): Promise<MilestoneMove>;
  /**
   * The Notes on the Pay run `id`, newest first, or `undefined` when Track
   * holds none or the User doesn't manage it: no one else sees Notes.
   */
  listPayRunNotes(id: string): Promise<PayRunNote[] | undefined>;
  /**
   * Adds a Note of `text`, already checked and trimmed, to the Pay run
   * `id`, as the User, if FGA, asked live, says they may manage it.
   * It's no Change: the Pay run's History and version stay as they are.
   */
  addPayRunNote(id: string, input: { text: string }): Promise<AddedNote>;
}

/** The request's Track data, set by the root's middleware. */
export const trackDataContext = createContext<TrackData>();

/**
 * Track's data, read as `user` and asked of FGA through `asker`, the
 * request's User's (ADR 0036). Each read asks what the User may see
 * (`pay-run-visibility.server.ts`): a list by the Accounts ListObjects
 * gives, cached; a Pay run or Pay group by a live Check. Only whoever
 * manages a Pay run (`mayManageAs`) writes to it, sees its Notes and History,
 * and reads its reasons and Authors. Each throws `FgaUnavailable` when FGA doesn't answer, never a
 * "no". Each write's Event goes to `publisher` once it commits (ADR 0068).
 */
export function createTrackData(
  db: Kysely<DB>,
  {
    user,
    asker,
    publisher,
  }: { user: Author; asker: Asker; publisher: Publisher<TrackEvent> },
): TrackData {
  const mayManage = (id: string, options?: { mutation?: boolean }) =>
    mayManagePayRunAs(db, asker, id, options);
  // The User as a Note keeps them, whatever else the context carries.
  const author: Author = { id: user.id, name: user.name, email: user.email };
  const seenPayRun = (id: string) => payRunSeenBy(db, asker, id);

  /**
   * `query` narrowed by the `filters` its columns answer for `viewer`: all
   * but the derived status and Overdue, which `derivedMatch` answers.
   */
  const filtered = (
    query: ReturnType<typeof payRunRows>,
    filters: PayRunFilters,
    viewer: Viewer,
  ) => {
    const search = filters.search?.trim();
    const pattern = search && `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    return query
      .$if(Boolean(pattern), (q) =>
        q.where((eb) =>
          eb.or([
            eb("payGroupCopies.name", "ilike", pattern!),
            eb("legalEntityCopies.legalName", "ilike", pattern!),
          ]),
        ),
      )
      .$if(filters.accountId !== undefined, (q) =>
        q.where(ofAccount(viewer, filters.accountId!, listedColumns)),
      )
      .$if(filters.legalEntityId !== undefined, (q) =>
        q.where("legalEntityCopies.id", "=", filters.legalEntityId!),
      )
      .$if(filters.payGroupId !== undefined, (q) =>
        q.where("payRuns.payGroupId", "=", filters.payGroupId!),
      )
      .$if(filters.operationsTeamId !== undefined, (q) =>
        q.where(
          "legalEntityCopies.operationsTeamId",
          "=",
          filters.operationsTeamId!,
        ),
      )
      .$if(filters.payrollProviderId !== undefined, (q) =>
        q.where((eb) =>
          eb(
            eb.fn.coalesce(
              "payGroupCopies.payrollProviderId",
              "legalEntityCopies.payrollProviderId",
            ),
            "=",
            filters.payrollProviderId!,
          ),
        ),
      )
      .$if(filters.cycleKind !== undefined, (q) =>
        q.where("payRuns.cycleKind", "=", filters.cycleKind!),
      )
      .$if(filters.payDateFrom !== undefined, (q) =>
        q.where("payRuns.payDate", ">=", filters.payDateFrom!),
      )
      .$if(filters.payDateTo !== undefined, (q) =>
        q.where("payRuns.payDate", "<=", filters.payDateTo!),
      );
  };

  /**
   * The Pay runs `filters` narrow to of those `viewer` may see, each with
   * its live Milestones, which one query reads for them all.
   */
  const rowsWithMilestones = async (filters: PayRunFilters, viewer: Viewer) => {
    const rows = await filtered(payRunRows(db), filters, viewer)
      .where(listedFor(viewer, listedColumns))
      .execute();
    const held = new Map<string, MilestoneRow[]>();
    for (const milestone of await liveMilestones(
      db,
      rows.map(({ id }) => id),
    )) {
      const milestones = held.get(milestone.payRunId) ?? [];
      milestones.push(milestone);
      held.set(milestone.payRunId, milestones);
    }
    return rows.map((row) => ({ row, milestones: held.get(row.id) ?? [] }));
  };

  /**
   * The Pay runs `filters` narrow to as the lists show them: the active by
   * Pay date ascending, then the historical by Pay date descending, each
   * then by id.
   */
  const listings = async (filters: PayRunFilters, viewer: Viewer) => {
    const today = todayUtc();
    const listed = (await rowsWithMilestones(filters, viewer))
      .map(({ row, milestones }) => listingOf(row, milestones, today))
      .filter((listing) => derivedMatch(listing, filters));
    const active = listed.filter(({ status }) => isActive(status));
    const historical = listed.filter(({ status }) => !isActive(status));
    return [
      ...active.sort(byPayDate),
      ...historical.sort(
        (a, b) => b.payDate.localeCompare(a.payDate) || byId(a, b),
      ),
    ];
  };

  /**
   * The Accounts the Account filter offers `viewer` for `rows`, by name:
   * those their Legal Entities belong to, and, for the Internal ones', those
   * they're the Employer of record of.
   */
  const accountsOf = async (
    rows: readonly {
      payGroupId: string;
      legalEntityId: string | null;
      accountId: string | null;
      accountName: string | null;
      operationsTeamId: string | null;
    }[],
    viewer: Viewer,
  ): Promise<Named[]> => {
    const internal = rows.filter(
      (row) => row.legalEntityId !== null && row.accountId === null,
    );
    return distinct([
      ...rows.map((row) => namedOf(row.accountId, row.accountName)),
      ...(await employedAccounts(db, viewer, internal)),
    ]);
  };

  /** What `viewer` can filter by: of every Pay run they may see. */
  const filterOptionsOf = async (
    viewer: Viewer,
  ): Promise<PayRunFilterOptions> => {
    const options: PayRunFilterOptions = {
      held: false,
      accounts: [],
      legalEntities: [],
      operationsTeams: [],
      payrollProviders: [],
    };
    const rows = await payRunRows(db)
      .where(listedFor(viewer, listedColumns))
      .execute();
    if (rows.length === 0) return options;
    const each = (named: (row: PayRunRow) => Named | null) =>
      [
        ...new Map(
          rows.flatMap((row) => {
            const one = named(row);
            return one ? [[one.id, one] as const] : [];
          }),
        ).values(),
      ].sort(
        (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
      );
    return {
      held: rows.length > 0,
      accounts: await accountsOf(rows, viewer),
      legalEntities: each((row) =>
        namedOf(row.legalEntityId, row.legalEntityName),
      ),
      operationsTeams: each((row) =>
        namedOf(row.operationsTeamId, row.operationsTeamName),
      ),
      payrollProviders: each((row) =>
        namedOf(row.payrollProviderId, row.payrollProviderName),
      ),
    };
  };

  /** The Pay groups Track holds a Pay run of, with their Copies' names. */
  const payGroupRows = () =>
    db
      .selectFrom(
        db.selectFrom("payRuns").select("payGroupId").distinct().as("held"),
      )
      .leftJoin("payGroupCopies", "payGroupCopies.id", "held.payGroupId")
      .leftJoin(
        "legalEntityCopies",
        "legalEntityCopies.id",
        "payGroupCopies.legalEntityId",
      )
      .leftJoin(
        "accountCopies",
        "accountCopies.id",
        "legalEntityCopies.accountId",
      )
      .select([
        "held.payGroupId",
        "payGroupCopies.name",
        "payGroupCopies.archived",
        "payGroupCopies.frequency",
        "legalEntityCopies.id as legalEntityId",
        "legalEntityCopies.legalName as legalEntityName",
        "legalEntityCopies.accountId",
        "legalEntityCopies.operationsTeamId",
        "accountCopies.name as accountName",
      ]);

  type PayGroupRow = Awaited<
    ReturnType<ReturnType<typeof payGroupRows>["executeTakeFirstOrThrow"]>
  >;

  const payGroupOf = (
    row: PayGroupRow,
  ): Omit<PayGroupListing, "latestStatus"> => ({
    id: row.payGroupId,
    name: row.name ?? row.payGroupId,
    archived: row.archived ?? false,
    frequency: row.frequency,
    legalEntity:
      row.legalEntityId === null
        ? null
        : {
            id: row.legalEntityId,
            name: row.legalEntityName ?? row.legalEntityId,
          },
    account:
      row.accountId === null
        ? null
        : { id: row.accountId, name: row.accountName ?? row.accountId },
  });

  return {
    async listPayRuns({ view = "active", ...filters } = {}) {
      const listed = await listings(filters, await viewerOf(db, asker));
      return view === "all"
        ? listed
        : listed.filter(
            ({ status }) => isActive(status) === (view === "active"),
          );
    },

    async readPayRunsProgress({ page, accountIsParty, ...filters } = {}) {
      const viewer = await viewerOf(db, asker);
      const [read, { held, accounts, operationsTeams }] = await Promise.all([
        rowsWithMilestones(filters, viewer),
        filterOptionsOf(viewer),
      ]);
      const progress = progressOfAll(read, todayUtc(), accountIsParty);
      const shown = pageOfList(progress.payRuns, page);
      return {
        ...progress,
        payRuns: shown.items,
        page: shown.page,
        pages: shown.pages,
        held,
        accounts,
        operationsTeams,
      };
    },

    async listPayGroups({
      query = "",
      accountId,
      legalEntityId,
      archived = false,
    } = {}) {
      const viewer = await viewerOf(db, asker);
      const columns = {
        payGroupId: "held.payGroupId",
        legalEntityId: "legalEntityCopies.id",
        accountId: "legalEntityCopies.accountId",
        operationsTeamId: "legalEntityCopies.operationsTeamId",
      };
      const rows = await payGroupRows()
        .select(
          (accountId === undefined
            ? sql<boolean>`true`
            : sql<boolean>`coalesce(${ofAccount(viewer, accountId, columns)}, false)`
          ).as("matchesAccount"),
        )
        .where(listedFor(viewer, columns))
        .$if(!archived, (qb) =>
          qb.where((eb) =>
            eb.or([
              eb("payGroupCopies.archived", "is", null),
              eb("payGroupCopies.archived", "=", false),
            ]),
          ),
        )
        .execute();
      // Each Pay group's Pay run with the latest Pay date, then id.
      const latest = new Map<string, PayRunListing>();
      for (const payRun of await listings({}, viewer)) {
        const held = latest.get(payRun.payGroup.id);
        if (!held || byPayDate(held, payRun) < 0) {
          latest.set(payRun.payGroup.id, payRun);
        }
      }
      const all = rows.map((row): PayGroupListing => ({
        ...payGroupOf(row),
        latestStatus: latest.get(row.payGroupId)!.status,
      }));
      const ofTheAccount = new Set(
        rows.flatMap((row) => (row.matchesAccount ? [row.payGroupId] : [])),
      );
      const needle = query.trim().toLowerCase();
      const matches = (each: PayGroupListing) =>
        (!needle ||
          each.name.toLowerCase().includes(needle) ||
          (each.legalEntity?.name.toLowerCase().includes(needle) ?? false)) &&
        ofTheAccount.has(each.id) &&
        (legalEntityId === undefined || each.legalEntity?.id === legalEntityId);
      return {
        payGroups: all.filter(matches).sort(byName),
        accounts: await accountsOf(rows, viewer),
        legalEntities: distinct(all.map(({ legalEntity }) => legalEntity)),
      };
    },

    async readPayGroup(id) {
      const row = await payGroupRows()
        .where("held.payGroupId", "=", id)
        .executeTakeFirst();
      if (!row) return undefined;
      const seen = await payGroupSeenBy(db, asker, id, legalEntityOf(row));
      if (!seen) return undefined;
      // Whoever may see a Pay group sees every one of its Pay runs.
      return {
        ...payGroupOf(row),
        accountViewable: seen.accountViewable,
        payRuns: await listings({ payGroupId: id }, { administrator: true }),
      };
    },

    async listPayRunFilterOptions() {
      return filterOptionsOf(await viewerOf(db, asker));
    },

    async readPayRun(id) {
      const seen = await seenPayRun(id);
      if (!seen) return undefined;
      const row = await payRunRows(db)
        .where("payRuns.id", "=", id)
        .executeTakeFirst();
      if (!row) return undefined;
      const today = todayUtc();
      const milestones = await liveMilestones(db, [id]);
      const listing = listingOf(row, milestones, today);
      const partyNames = partyNamesOf(row);
      const cancelled = listing.status === "cancelled";
      return {
        ...listing,
        scheduleId: row.scheduleId,
        scheduleNumber: row.scheduleNumber,
        periodFirstDay: row.periodFirstDay,
        periodLastDay: row.periodLastDay,
        milestones: milestones.map((milestone): PayRunMilestone =>
          withheld(
            {
              id: milestone.id,
              position: milestone.position,
              name: milestone.name,
              side: milestone.side,
              role: milestone.role,
              plannedDate: milestone.plannedDate,
              parties: partiesOf(milestone.parties, partyNames),
              state: milestone.state,
              overdue: !cancelled && isOverdue(milestone, today),
              completedAt: milestone.completedAt?.toISOString() ?? null,
              reason: milestone.reason,
              completedBy: milestone.completedBy,
            },
            seen,
          ),
        ),
        locked: row.offCycleArchived === true,
        superseded: await hasVersions(db, id),
        ...seen,
      };
    },

    async findScheduledPayRun(scheduleId) {
      const row = await db
        .selectFrom("payRuns")
        .select("id")
        .where("scheduleId", "=", scheduleId)
        .executeTakeFirst();
      return row && (await seenPayRun(row.id)) ? row.id : undefined;
    },

    async listPayRunVersions(id) {
      if (!(await seenPayRun(id))) return undefined;
      return listVersions(db, id);
    },

    async readPayRunVersion(id, number) {
      const seen = await seenPayRun(id);
      if (!seen) return undefined;
      const version = await readVersion(db, id, number);
      if (!version) return undefined;
      const row = await payRunRows(db)
        .where("payRuns.id", "=", id)
        .executeTakeFirstOrThrow();
      const partyNames = partyNamesOf(row);
      return {
        ...version,
        milestones: version.milestones.map((each) =>
          withheld(
            {
              ...each,
              parties: partiesOf(each.parties ?? null, partyNames),
            },
            seen,
          ),
        ),
        manages: seen.manages,
      };
    },

    async readPayRunHistory(id, { page } = {}) {
      if (!(await mayManage(id))) return undefined;
      const milestones = await db
        .selectFrom("payRunMilestones")
        .select(["id", "name"])
        .where("payRunId", "=", id)
        .execute();
      const names = new Map(milestones.map(({ id, name }) => [id, name]));
      const superseded = await supersededBy(db, id);
      const { changes, ...pages } = await readHistory(db, {
        records: [
          { record: payRunRecord, id },
          ...milestones.map((milestone) => ({
            record: payRunMilestoneRecord,
            id: milestone.id,
          })),
        ],
        page,
      });
      return {
        ...pages,
        changes: changes.map((change): PayRunChange => {
          const version =
            change.reason === undefined
              ? undefined
              : superseded.get(change.reason);
          return {
            ...change,
            ...(change.record === payRunMilestoneRecord
              ? { subject: names.get(change.recordId) }
              : {}),
            ...(version === undefined ? {} : { superseded: version }),
          };
        }),
      };
    },

    async moveMilestone(payRunId, milestoneId, move) {
      if (!(await mayManage(payRunId, { mutation: true }))) {
        return { ok: false, failure: "notPermitted" };
      }
      return moveMilestone(
        db,
        { author, publisher },
        payRunId,
        milestoneId,
        move,
      );
    },

    async listPayRunNotes(id) {
      if (!(await mayManage(id))) return undefined;
      return listNotes(db, id);
    },

    async addPayRunNote(id, { text }) {
      // Live, so a former member can't add one while FGA's reads lag.
      if (!(await mayManage(id, { mutation: true }))) {
        return { ok: false, failure: "notPermitted" };
      }
      return addNote(db, { author, publisher }, id, text);
    },
  };
}

/** The columns of `payRunRows` a list's visibility (`listedFor`) reads. */
const listedColumns = {
  payGroupId: "payRuns.payGroupId",
  legalEntityId: "legalEntityCopies.id",
  accountId: "legalEntityCopies.accountId",
  operationsTeamId: "legalEntityCopies.operationsTeamId",
};

/** Whether `listing` has the derived status and Overdue `filters` ask for. */
const derivedMatch = (listing: PayRunListing, filters: PayRunFilters) =>
  (filters.status === undefined || listing.status === filters.status) &&
  (!filters.overdue || listing.overdue);

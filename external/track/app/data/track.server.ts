// Track's data (the seam every loader, action and Tool reads and writes
// through): `createTrackData`, for one request's User, set on
// `trackDataContext` by the root's middleware. What a User may see is
// decided here, asked of FGA through the request's asker, by the rules of
// `pay-run-visibility.server.ts`.
import { type Author, newId } from "@poc/db";
import type { Asker } from "@poc/fga";
import {
  addChange,
  type RecordChange,
  type RecordChangesPage,
  readHistory,
} from "@poc/history";
import { type Kysely, type Selectable, sql } from "kysely";
import { createContext } from "react-router";

import type { DB, PayRunNotes } from "../../db/types.ts";
import type { PayRunFilters } from "../lib/pay-run-filters.ts";
import {
  type CycleKind,
  isActive,
  isOpen,
  isOverdue,
  type MilestoneState,
  needsReason,
  type PayRunStatus,
  payRunStatusOf,
  reasonMaxLength,
  todayUtc,
} from "../lib/pay-runs.ts";
import {
  milestoneFields,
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
import {
  isAdministratorAs,
  listedFor,
  payGroupSeenBy,
  type Viewer,
  viewerOf,
  withheld,
} from "./pay-run-visibility.server.ts";

export type { PayRunVersion, PayRunVersionListing };

/** A record a Pay run names, by Entities' or Account's id and its name. */
export interface Named {
  id: string;
  /** Its id, while Track's Copy doesn't hold it. */
  name: string;
}

/** A Pay run as the Pay runs list shows it. */
export interface PayRunListing {
  /** Track's own id, the same across Schedule versions. */
  id: string;
  cycleKind: CycleKind;
  payDate: string;
  payGroup: Named;
  /** Its Pay group's, or `null` while Track's Copies don't say which. */
  legalEntity: Named | null;
  /**
   * Its effective Operations team, its Legal Entity's, as Track's Copies
   * say now, or `null` when it has none or they don't say.
   */
  operationsTeam: Named | null;
  /**
   * Its effective Payroll provider, its Pay group's, or else its Legal
   * Entity's, as Track's Copies say now, or `null` when neither says.
   */
  payrollProvider: Named | null;
  /** Its Pay run status, derived from its live Milestones. */
  status: PayRunStatus;
  /** Whether any of its Milestones is Overdue, by today's UTC date. */
  overdue: boolean;
  /** Its first open Milestone, in order, or `null` once none is open. */
  nextMilestone: { name: string; plannedDate: string } | null;
  /**
   * Whether any of its parents, its Account, Legal Entity, Pay group,
   * Supplementary cycle or Off-cycle, is Archived, as Track's Copies say.
   */
  archived: boolean;
}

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
  /** Entities' id of the Account whose Pay groups to list. */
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
  state: MilestoneState;
  /** Open and planned before today's UTC date. */
  overdue: boolean;
  /** When it was Completed, an ISO time, while it is. */
  completedAt: string | null;
  /**
   * Why it's Blocked or Skipped, while it is: an Administrator's alone,
   * `null` to anyone else.
   */
  reason: string | null;
  /** Who Completed it, while it is: an Administrator's alone, else `null`. */
  completedBy: Author | null;
}

/** What moving a Milestone did: `ok`, or why it was refused. */
export type MilestoneMove =
  | { ok: true }
  | {
      ok: false;
      failure:
        | "notPermitted"
        | "notFound"
        | "reasonRequired"
        | "reasonTooLong"
        | "offCycleArchived";
    };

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
  /** Its Legal Entity's, or `null` when Internal or not yet known. */
  account: Named | null;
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
   * Whether the User is an Administrator, who alone moves Milestones and
   * sees reasons, Authors and History.
   */
  administrator: boolean;
}

/** A Note an Administrator keeps on a Pay run: never changed or removed. */
export interface PayRunNote {
  id: string;
  /** Plain text, trimmed, its line breaks kept. */
  text: string;
  /** Who wrote it, as they were then. */
  by: Author;
  /** When it was written. */
  at: Date;
}

/** What adding a Note did: added it, or why not. */
export type AddedNote =
  | { ok: true; note: PayRunNote }
  | { ok: false; failure: "notPermitted" | "notFound" };

export interface TrackData {
  /**
   * The Pay runs the User may see in `view` (active by default): every one
   * for an Administrator, else those of their Accounts' Legal Entities and
   * their EOR workers' Pay groups (`listedFor`), narrowed by every filter
   * given (`PayRunFilters`). Active ones come by Pay date ascending,
   * historical ones descending, then by id.
   */
  listPayRuns(
    options?: { view?: PayRunView } & PayRunFilters,
  ): Promise<PayRunListing[]>;
  /**
   * What the User's Pay runs list can be filtered by: the Accounts, Legal
   * Entities, effective Operations teams and effective Payroll providers of
   * the Pay runs they may see, active and historical, each once, by name.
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
   * Page `page` of the History of the Pay run `id` and every one of its
   * Milestones, as one, newest first, or `undefined` when the User isn't
   * an Administrator, who alone sees History.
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
   * `state`, last write winning, as an Administrator alone may, asked of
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
   * holds none or the User isn't an Administrator, who alone sees Notes.
   */
  listPayRunNotes(id: string): Promise<PayRunNote[] | undefined>;
  /**
   * Adds a Note of `text`, already checked and trimmed, to the Pay run
   * `id`, as the User, if FGA, asked live, says they're an Administrator.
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
 * gives, cached; a Pay run or Pay group by a live Check. Only an
 * Administrator writes, sees Notes and History, and reads reasons and
 * Authors. Each throws `FgaUnavailable` when FGA doesn't answer, never a
 * "no".
 */
export function createTrackData(
  db: Kysely<DB>,
  { user, asker }: { user: Author; asker: Asker },
): TrackData {
  const isAdministrator = (options?: { mutation?: boolean }) =>
    isAdministratorAs(asker, options);
  // The User as a Note keeps them, whatever else the context carries.
  const author: Author = { id: user.id, name: user.name, email: user.email };
  /** The live Milestones of the Pay runs `ids`, in order. */
  const liveMilestones = (ids: string[]) =>
    ids.length === 0
      ? Promise.resolve([])
      : db
          .selectFrom("payRunMilestones")
          .select([
            "id",
            "payRunId",
            "position",
            "name",
            "side",
            "role",
            "plannedDate",
            "state",
            "reason",
            "completedAt",
            "completedBy",
          ])
          .where("payRunId", "in", ids)
          .where("removed", "=", false)
          .orderBy("payRunId")
          .orderBy("position")
          .execute();
  type MilestoneRow = Awaited<ReturnType<typeof liveMilestones>>[number];

  /**
   * What a Pay run's live Milestones, in order, say of it today, `cancelled`
   * when its Off-cycle is Archived: a Cancelled one is never Overdue.
   */
  const progressOf = (
    milestones: MilestoneRow[],
    today: string,
    cancelled: boolean,
  ) => {
    const next = milestones.find(({ state }) => isOpen(state));
    const status = payRunStatusOf(
      milestones.map(({ state }) => state),
      { cancelled },
    );
    return {
      status,
      overdue:
        status !== "cancelled" &&
        milestones.some((milestone) => isOverdue(milestone, today)),
      nextMilestone: next
        ? { name: next.name, plannedDate: next.plannedDate }
        : null,
    };
  };

  /** Pay runs with the names their Copies give them. */
  const payRuns = () =>
    db
      .selectFrom("payRuns")
      .leftJoin("payGroupCopies", "payGroupCopies.id", "payRuns.payGroupId")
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
      .leftJoin(
        "supplementaryCycleCopies",
        "supplementaryCycleCopies.id",
        "payRuns.supplementaryCycleId",
      )
      .leftJoin("offCycleCopies", "offCycleCopies.id", "payRuns.offCycleId")
      // Worked out as it's read, never kept: a reassignment shows at once.
      .leftJoin(
        "operationsTeamCopies",
        "operationsTeamCopies.id",
        "legalEntityCopies.operationsTeamId",
      )
      .leftJoin("payrollProviderCopies", (join) =>
        join.onRef(
          "payrollProviderCopies.id",
          "=",
          sql`coalesce(${sql.ref("payGroupCopies.payrollProviderId")}, ${sql.ref("legalEntityCopies.payrollProviderId")})`,
        ),
      )
      .select((eb) => [
        "legalEntityCopies.operationsTeamId",
        "operationsTeamCopies.name as operationsTeamName",
        eb.fn
          .coalesce(
            "payGroupCopies.payrollProviderId",
            "legalEntityCopies.payrollProviderId",
          )
          .as("payrollProviderId"),
        "payrollProviderCopies.name as payrollProviderName",
      ])
      .select([
        "payRuns.id",
        "payRuns.cycleKind",
        "payRuns.payDate",
        "payRuns.payGroupId",
        "payGroupCopies.name as payGroupName",
        "legalEntityCopies.id as legalEntityId",
        "legalEntityCopies.legalName as legalEntityName",
        "legalEntityCopies.accountId",
        "accountCopies.name as accountName",
        "payRuns.scheduleId",
        "payRuns.scheduleNumber",
        "payRuns.periodFirstDay",
        "payRuns.periodLastDay",
        // Whether each parent is Archived, `null` while its Copy is missing.
        "accountCopies.archived as accountArchived",
        "legalEntityCopies.archived as legalEntityArchived",
        "payGroupCopies.archived as payGroupArchived",
        "supplementaryCycleCopies.archived as supplementaryCycleArchived",
        "offCycleCopies.archived as offCycleArchived",
      ]);

  /**
   * How the User sees the Pay run `id`, asked live (`payGroupSeenBy`), or
   * `undefined` when Track holds none or they may not see it.
   */
  const seenPayRun = async (id: string) => {
    const row = await db
      .selectFrom("payRuns")
      .leftJoin("payGroupCopies", "payGroupCopies.id", "payRuns.payGroupId")
      .leftJoin(
        "legalEntityCopies",
        "legalEntityCopies.id",
        "payGroupCopies.legalEntityId",
      )
      .select([
        "payRuns.payGroupId",
        "legalEntityCopies.id as legalEntityId",
        "legalEntityCopies.accountId",
      ])
      .where("payRuns.id", "=", id)
      .executeTakeFirst();
    return row && payGroupSeenBy(db, asker, row.payGroupId, legalEntityOf(row));
  };

  /**
   * `query` narrowed by the `filters` its columns answer: all but the
   * derived status and Overdue, which `derivedMatch` answers.
   */
  const filtered = (
    query: ReturnType<typeof payRuns>,
    filters: PayRunFilters,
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
        q.where("legalEntityCopies.accountId", "=", filters.accountId!),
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

  type Row = Awaited<
    ReturnType<ReturnType<typeof payRuns>["executeTakeFirstOrThrow"]>
  >;

  const listingOf = (
    row: Row,
    milestones: MilestoneRow[],
    today: string,
  ): PayRunListing => ({
    ...progressOf(milestones, today, row.offCycleArchived === true),
    id: row.id,
    cycleKind: row.cycleKind,
    payDate: row.payDate,
    payGroup: { id: row.payGroupId, name: row.payGroupName ?? row.payGroupId },
    legalEntity:
      row.legalEntityId === null
        ? null
        : {
            id: row.legalEntityId,
            name: row.legalEntityName ?? row.legalEntityId,
          },
    archived: [
      row.accountArchived,
      row.legalEntityArchived,
      row.payGroupArchived,
      row.supplementaryCycleArchived,
      row.offCycleArchived,
    ].includes(true),
    operationsTeam: namedOf(row.operationsTeamId, row.operationsTeamName),
    payrollProvider: namedOf(row.payrollProviderId, row.payrollProviderName),
  });

  /**
   * The Pay runs `filters` narrow to as the lists show them: the active by
   * Pay date ascending, then the historical by Pay date descending, each
   * then by id.
   */
  const listings = async (filters: PayRunFilters, viewer: Viewer) => {
    const today = todayUtc();
    const rows = await filtered(payRuns(), filters)
      .where(listedFor(viewer, listedColumns))
      .execute();
    const milestones = new Map<string, MilestoneRow[]>();
    for (const milestone of await liveMilestones(rows.map(({ id }) => id))) {
      const held = milestones.get(milestone.payRunId) ?? [];
      held.push(milestone);
      milestones.set(milestone.payRunId, held);
    }
    const listed = rows
      .map((row) => listingOf(row, milestones.get(row.id) ?? [], today))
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

    async listPayGroups({
      query = "",
      accountId,
      legalEntityId,
      archived = false,
    } = {}) {
      const viewer = await viewerOf(db, asker);
      const rows = await payGroupRows()
        .where(
          listedFor(viewer, {
            payGroupId: "held.payGroupId",
            legalEntityId: "legalEntityCopies.id",
            accountId: "legalEntityCopies.accountId",
          }),
        )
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
      const needle = query.trim().toLowerCase();
      const matches = (each: PayGroupListing) =>
        (!needle ||
          each.name.toLowerCase().includes(needle) ||
          (each.legalEntity?.name.toLowerCase().includes(needle) ?? false)) &&
        (accountId === undefined || each.account?.id === accountId) &&
        (legalEntityId === undefined || each.legalEntity?.id === legalEntityId);
      return {
        payGroups: all.filter(matches).sort(byName),
        accounts: distinct(all.map(({ account }) => account)),
        legalEntities: distinct(all.map(({ legalEntity }) => legalEntity)),
      };
    },

    async readPayGroup(id) {
      const row = await payGroupRows()
        .where("held.payGroupId", "=", id)
        .executeTakeFirst();
      if (!row) return undefined;
      if (!(await payGroupSeenBy(db, asker, id, legalEntityOf(row)))) {
        return undefined;
      }
      // Whoever may see a Pay group sees every one of its Pay runs.
      return {
        ...payGroupOf(row),
        payRuns: await listings({ payGroupId: id }, { administrator: true }),
      };
    },

    async listPayRunFilterOptions() {
      const options: PayRunFilterOptions = {
        held: false,
        accounts: [],
        legalEntities: [],
        operationsTeams: [],
        payrollProviders: [],
      };
      const viewer = await viewerOf(db, asker);
      const rows = await payRuns()
        .where(listedFor(viewer, listedColumns))
        .execute();
      if (rows.length === 0) return options;
      const each = (named: (row: Row) => Named | null) =>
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
        accounts: each((row) => namedOf(row.accountId, row.accountName)),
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
    },

    async readPayRun(id) {
      const seen = await seenPayRun(id);
      if (!seen) return undefined;
      const row = await payRuns()
        .where("payRuns.id", "=", id)
        .executeTakeFirst();
      if (!row) return undefined;
      const today = todayUtc();
      const milestones = await liveMilestones([id]);
      const listing = listingOf(row, milestones, today);
      const cancelled = listing.status === "cancelled";
      return {
        ...listing,
        scheduleId: row.scheduleId,
        scheduleNumber: row.scheduleNumber,
        periodFirstDay: row.periodFirstDay,
        periodLastDay: row.periodLastDay,
        account:
          row.accountId === null
            ? null
            : { id: row.accountId, name: row.accountName ?? row.accountId },
        milestones: milestones.map((milestone): PayRunMilestone =>
          withheld(
            {
              id: milestone.id,
              position: milestone.position,
              name: milestone.name,
              side: milestone.side,
              role: milestone.role,
              plannedDate: milestone.plannedDate,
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
        administrator: seen.administrator,
      };
    },

    async listPayRunVersions(id) {
      if (!(await seenPayRun(id))) return undefined;
      return listVersions(db, id);
    },

    async readPayRunVersion(id, number) {
      const seen = await seenPayRun(id);
      if (!seen) return undefined;
      const version = await readVersion(db, id, number);
      return (
        version && {
          ...version,
          milestones: version.milestones.map((each) => withheld(each, seen)),
          administrator: seen.administrator,
        }
      );
    },

    async readPayRunHistory(id, { page } = {}) {
      if (!(await isAdministrator())) return undefined;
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

    async moveMilestone(payRunId, milestoneId, { state, reason }) {
      if (!(await isAdministrator({ mutation: true }))) {
        return { ok: false, failure: "notPermitted" };
      }
      const kept = needsReason(state) ? (reason ?? "").trim() : null;
      if (kept === "") return { ok: false, failure: "reasonRequired" };
      if (kept && kept.length > reasonMaxLength) {
        return { ok: false, failure: "reasonTooLong" };
      }
      return db.transaction().execute(async (trx): Promise<MilestoneMove> => {
        const before = await trx
          .selectFrom("payRunMilestones")
          .selectAll()
          .where("id", "=", milestoneId)
          .where("payRunId", "=", payRunId)
          .where("removed", "=", false)
          .forUpdate()
          .executeTakeFirst();
        if (!before) return { ok: false, failure: "notFound" };
        // Locked while its Off-cycle is Archived, reopening included.
        const offCycle = await trx
          .selectFrom("payRuns")
          .innerJoin(
            "offCycleCopies",
            "offCycleCopies.id",
            "payRuns.offCycleId",
          )
          .select("offCycleCopies.archived")
          .where("payRuns.id", "=", payRunId)
          .executeTakeFirst();
        if (offCycle?.archived)
          return { ok: false, failure: "offCycleArchived" };
        if (before.state === state && before.reason === kept) {
          return { ok: true };
        }
        // Completed keeps its first stamp while it stays Completed.
        const completion =
          state !== "completed"
            ? { completedAt: null, completedBy: null }
            : before.state === "completed"
              ? {
                  completedAt: before.completedAt,
                  completedBy: before.completedBy,
                }
              : { completedAt: new Date(), completedBy: author };
        const after = await trx
          .updateTable("payRunMilestones")
          .set({
            state,
            reason: kept,
            completedAt: completion.completedAt,
            completedBy: completion.completedBy,
            version: before.version + 1,
            updatedAt: new Date(),
          })
          .where("id", "=", milestoneId)
          .returningAll()
          .executeTakeFirstOrThrow();
        await addChange(trx, {
          record: payRunMilestoneRecord,
          kind: "edited",
          by: author,
          before: milestoneFields(before),
          after: milestoneFields(after),
        });
        return { ok: true };
      });
    },

    async listPayRunNotes(id) {
      if (!(await isAdministrator())) return undefined;
      const payRun = await db
        .selectFrom("payRuns")
        .select("id")
        .where("id", "=", id)
        .executeTakeFirst();
      if (!payRun) return undefined;
      const notes = await db
        .selectFrom("payRunNotes")
        .select(noteColumns)
        .where("payRunId", "=", id)
        .orderBy("at", "desc")
        .orderBy("id", "desc")
        .execute();
      return notes.map(toNote);
    },

    async addPayRunNote(id, { text }) {
      // Live, so a former Administrator can't add one while FGA's reads lag.
      if (!(await isAdministrator({ mutation: true }))) {
        return { ok: false, failure: "notPermitted" };
      }
      const payRun = await db
        .selectFrom("payRuns")
        .select("id")
        .where("id", "=", id)
        .executeTakeFirst();
      if (!payRun) return { ok: false, failure: "notFound" };
      const note = await db
        .insertInto("payRunNotes")
        .values({ id: newId(), payRunId: id, text, author })
        .returning(noteColumns)
        .executeTakeFirstOrThrow();
      return { ok: true, note: toNote(note) };
    },
  };
}

/** The columns of `payRuns()` a list's visibility (`listedFor`) reads. */
const listedColumns = {
  payGroupId: "payRuns.payGroupId",
  legalEntityId: "legalEntityCopies.id",
  accountId: "legalEntityCopies.accountId",
};

/** The Legal Entity a row names, as visibility asks, `undefined` if unheld. */
const legalEntityOf = (row: {
  legalEntityId: string | null;
  accountId: string | null;
}) => (row.legalEntityId === null ? undefined : { accountId: row.accountId });

/** Whether `listing` has the derived status and Overdue `filters` ask for. */
const derivedMatch = (listing: PayRunListing, filters: PayRunFilters) =>
  (filters.status === undefined || listing.status === filters.status) &&
  (!filters.overdue || listing.overdue);

/** The record `id` names, by its Copy's `name` or else its id, if any. */
const namedOf = (id: string | null, name: string | null): Named | null =>
  id === null ? null : { id, name: name ?? id };

const noteColumns = ["id", "text", "author", "at"] as const;

/** Pay runs by Pay date, then id. */
function byPayDate(a: PayRunListing, b: PayRunListing) {
  return a.payDate.localeCompare(b.payDate) || byId(a, b);
}

function byId(a: { id: string }, b: { id: string }) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Records by name, then id. */
function byName(a: Named, b: Named) {
  return a.name.localeCompare(b.name) || byId(a, b);
}

/** The records named, each once, by name. */
function distinct(named: (Named | null)[]): Named[] {
  const byIds = new Map<string, Named>();
  for (const each of named) if (each) byIds.set(each.id, each);
  return [...byIds.values()].sort(byName);
}

/** A Note as the pages show it, from its row. */
function toNote({
  author,
  ...note
}: Pick<Selectable<PayRunNotes>, (typeof noteColumns)[number]>): PayRunNote {
  return { ...note, by: author };
}

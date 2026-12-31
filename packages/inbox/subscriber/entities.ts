/**
 * Who each of Entities' Events is told to, and what (ADR 0116, "Entities
 * tells people about membership"): someone added to an Operations team or
 * Payroll provider, that they now have access, in words that fit the team's
 * Team kind (ADR 0123); an Operations team's other
 * members and the other Administrators, when an Administrator adds
 * themselves; Administrators, of Entities' reminders (ADR 0074); and whoever
 * started a Bulk generation, when it ends. Someone whose membership ends is
 * never told.
 */

import {
  accountsPage,
  type AppPage,
  bulkGenerationPage,
  filesToDoPage,
  operationsTeamMembersPage,
  payrollProviderMembersPage,
  payrollProviderOverseasBasisPage,
  workersPage,
  yourFilesPage,
} from "@poc/chrome/record-pages";
import {
  type Author,
  type BulkGenerationEndedDetail,
  bulkGenerationEndedDetailType,
  type EntitiesEvent,
  type OperationsTeamDetail,
  operationsTeamDetailTypes,
  operationsTeamMember,
  type OverseasBasisReviewDueDetail,
  overseasBasisReviewDueDetailType,
  type PayrollProviderDetail,
  payrollProviderDetailTypes,
  type PayrollProviderMembershipsEndingDetail,
  payrollProviderMembershipsEndingDetailType,
} from "@poc/events";
import type { UserLister } from "@poc/fga";
import { subscriberId } from "@poc/notifications/server";

import { accessGiven, entitiesChanged } from "../novu/setup.ts";
import { day } from "./files.ts";
import { administrators, type FoundNotification, keys } from "./recipients.ts";

/**
 * One User's Notification from Entities: on `access-given` for "You now have
 * access", which nobody can turn off.
 */
export type EntitiesNotification = FoundNotification<
  typeof entitiesChanged | typeof accessGiven
>;

type Words = Pick<EntitiesNotification, "subject" | "body">;

const notification = (
  workflow: EntitiesNotification["workflow"],
  to: string,
  { subject, body }: Words,
  { app, to: path }: AppPage,
): EntitiesNotification => ({
  workflow,
  to,
  subject,
  body,
  data: { app, path },
});

/**
 * The members an Event leaves, and those of them it added, as keys. None
 * added unless it says who they were before in a shape we know: `before` has
 * no schema, and Entities may be a deploy ahead or behind. Nor by System,
 * which only ends memberships, or moves one to its member's new email.
 */
function membersOf(
  by: Author,
  members: { email: string }[] | undefined,
  before: Record<string, unknown> | undefined,
): { members: string[]; added: string[] } {
  const were = operationsTeamMember.array().safeParse(before?.members);
  const emails = (each: { email: string }[]) =>
    keys(
      each.map(({ email }) => email),
      new Set(),
    );
  const are = emails(members ?? []);
  if (!were.success || by.id === "system") return { members: are, added: [] };
  const had = emails(were.data);
  return { members: are, added: are.filter((email) => !had.includes(email)) };
}

/** What a Team kind's members are told, of a team called `name`. */
interface KindWords {
  /** What follows "You now have access to". */
  access: (name: string) => string;
  /** What someone added can do now. */
  can: string;
  /** What an Administrator who added themselves does now, after "so they". */
  joined: string;
  /** The App it gives: a member may not see Entities (ADR 0109). */
  opens: AppPage;
}

/**
 * By Team kind (ADR 0123). A Finance or Onboarding team's members gain
 * nothing, so nobody is told of theirs, nor of a kind missing here.
 */
const wordsByKind = new Map<string, KindWords>([
  [
    "payroll",
    {
      access: (name) => `${possessive(name)} files`,
      can: "In Files, you can now see what it sends and receives, and send and ask for files yourself.",
      joined: "can now open its files",
      opens: filesToDoPage,
    },
  ],
  [
    "hr",
    {
      access: (name) => `the Workers ${name} covers`,
      can: "In Worker, you can now see and change every Worker it covers, and in Time, decide their Leave.",
      joined: "now look after the Workers it covers",
      opens: workersPage,
    },
  ],
  [
    "account",
    {
      access: (name) => `the Accounts ${name} covers`,
      can: "In Account, you can now see and change every Account it covers, and manage its Account members.",
      joined: "now look after the Accounts it covers",
      opens: accountsPage,
    },
  ],
]);

/**
 * An Operations team changed: told of only when it gains a member, and its
 * Team kind gives them something. A publisher a deploy behind sends no kind,
 * and has only Payroll teams.
 */
async function teamNotifications(
  {
    by,
    operationsTeam: { id, name, kind = "payroll", ...team },
    before,
  }: OperationsTeamDetail,
  users: UserLister,
): Promise<EntitiesNotification[]> {
  const words = wordsByKind.get(kind);
  if (!words) return [];
  const { members, added } = membersOf(by, team.members, before);
  const actor = subscriberId(by.email);
  const told = added
    .filter((email) => email !== actor)
    .map((email) =>
      notification(
        accessGiven,
        email,
        {
          subject: `You now have access to ${words.access(name)}`,
          body: `${by.name} added you to ${name}. ${words.can}`,
        },
        words.opens,
      ),
    );
  if (!added.includes(actor)) return told;

  const joined: Words = {
    subject: `${by.name} joined ${name}`,
    body: `${by.name} added themselves to ${name}, so they ${words.joined}.`,
  };
  const others = await administrators(users, new Set([actor, ...added]));
  return [
    ...told,
    ...others.map((email) =>
      notification(
        entitiesChanged,
        email,
        joined,
        operationsTeamMembersPage(id),
      ),
    ),
    // Only an Administrator can open the team in Entities.
    ...members
      .filter((email) => !added.includes(email) && !others.includes(email))
      .map((email) =>
        notification(entitiesChanged, email, joined, words.opens),
      ),
  ];
}

/** A Payroll provider changed: told of only when it gains a member. */
function providerNotifications({
  by,
  payrollProvider: { name, ...provider },
  before,
}: PayrollProviderDetail): EntitiesNotification[] {
  return membersOf(by, provider.members, before)
    .added.filter((email) => email !== subscriberId(by.email))
    .map((email) =>
      notification(
        accessGiven,
        email,
        {
          subject: `You now have access for ${name}`,
          body: `${by.name} added you to ${name}. You can now exchange its files with us in Files, and see the Pay groups it runs and their Legal Entities.`,
        },
        yourFilesPage,
      ),
    );
}

/** "UK Operations’", "Liffey Payroll’s". */
const possessive = (name: string) =>
  /s$/i.test(name) ? `${name}’` : `${name}’s`;

/** How many memberships end, and when: one Notification for a provider. */
function membershipsEnding({
  payrollProviderName: name,
  members,
}: PayrollProviderMembershipsEndingDetail): Words {
  const days = members.map(({ endsOn }) => endsOn).sort();
  const first = days[0]!;
  const last = days.at(-1)!;
  const when =
    first === last
      ? `on ${day(first)}`
      : `between ${day(first)} and ${day(last)}`;
  return {
    subject: `${possessive(name)} memberships are ending`,
    body:
      members.length === 1
        ? `1 membership of ${name} ends ${when}. Renew it before then, or that member loses their access.`
        : `${members.length} memberships of ${name} end ${when}. Renew them before then, or those members lose their access.`,
  };
}

/**
 * An Overseas basis due for review, by its date alone: the job may remind
 * late, so never by how many days are left.
 */
const overseasBasisDue = ({
  payrollProviderName: name,
  overseasBasis: { reviewDate },
}: OverseasBasisReviewDueDetail): Words => ({
  subject: `${possessive(name)} Overseas basis is due for review`,
  body: `${possessive(name)} Overseas basis is in force until the end of ${day(reviewDate)}. After that we can’t send it files, and it can’t download those we sent, until an Administrator records it again.`,
});

/** A reminder, to every Administrator. */
const reminders = async (users: UserLister, words: Words, page: AppPage) =>
  (await administrators(users)).map((email) =>
    notification(entitiesChanged, email, words, page),
  );

/** How a Bulk generation ended, and how many of its Cycles had problems. */
function bulkGenerationEnded({
  outcome,
  cycles: { total, done, problems },
}: BulkGenerationEndedDetail): Words {
  const had = `${problems || "none"} had problems.`;
  return outcome === "finished"
    ? {
        subject: "Bulk generation finished",
        body: `${total} ${total === 1 ? "Cycle" : "Cycles"} done: ${had}`,
      }
    : {
        subject: "Bulk generation stopped",
        body: `It stopped after ${done} of ${total} Cycles: ${had} Open it to generate the rest.`,
      };
}

/** A Bulk generation ended: told of only to whoever started it. */
function starterNotifications(
  detail: BulkGenerationEndedDetail,
): EntitiesNotification[] {
  const to = subscriberId(detail.by.email);
  if (!to || detail.by.id === "system") return [];
  return [
    notification(
      entitiesChanged,
      to,
      bulkGenerationEnded(detail),
      bulkGenerationPage(detail.bulkGenerationId),
    ),
  ];
}

/**
 * The Notifications one of Entities' Events makes, one for each User told.
 * None for any other Event, such as a record announced again, which only
 * fills Copies (ADR 0045). Throws whatever FGA throws, so the Event is
 * retried.
 */
export async function entitiesNotifications(
  event: EntitiesEvent,
  users: UserLister,
): Promise<EntitiesNotification[]> {
  switch (event.detailType) {
    case operationsTeamDetailTypes.changed:
      return teamNotifications(event.detail, users);
    case payrollProviderDetailTypes.changed:
      return providerNotifications(event.detail);
    case payrollProviderMembershipsEndingDetailType:
      return reminders(
        users,
        membershipsEnding(event.detail),
        payrollProviderMembersPage(event.detail.payrollProviderId),
      );
    case overseasBasisReviewDueDetailType:
      return reminders(
        users,
        overseasBasisDue(event.detail),
        payrollProviderOverseasBasisPage(event.detail.payrollProviderId),
      );
    case bulkGenerationEndedDetailType:
      return starterNotifications(event.detail);
    default:
      return [];
  }
}

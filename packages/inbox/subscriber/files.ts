/**
 * Who each of Files' Events is told to, and what (ADR 0116). An Event names
 * the two sides of a Transfer or File request, never who's on them, so the
 * Inbox asks FGA's ListUsers (ADR 0072), or tells the one person it's for.
 *
 * To tell someone of a new Event, give it a line in `tellings`: the compiler
 * asks for one as soon as `@poc/events` has its `detail-type`.
 */

import {
  type AppPage,
  fileRequestPage,
  transferPage,
  yourFilesPage,
} from "@poc/chrome/record-pages";
import {
  type Author,
  type FileRequestDetail,
  fileRequestDetailTypes,
  type FilesEvent,
  filesReminderDetailTypes,
  type TransferDetail,
  transferDetailTypes,
} from "@poc/events";
import { platform, type UserLister } from "@poc/fga";
import { subscriberId } from "@poc/notifications/server";

import { filesChanged, filesCritical } from "../novu/setup.ts";
import { keys } from "./recipients.ts";
import { parts } from "./time-off.ts";

/** One User's Notification about a Transfer or File request. */
export interface FilesNotification {
  /** `files-critical` for a possible breach, which nobody can turn off. */
  workflow: typeof filesChanged | typeof filesCritical;
  /** The recipient: their email, trimmed and lowercased (ADR 0021). */
  to: string;
  subject: string;
  body: string;
  data: { app: string; path: string };
}

type Side = "operations_team" | "counterparty";

/** What an Event says of the two sides. */
type Sides = Pick<
  TransferDetail["transfer"],
  "counterparty" | "operationsTeam" | "legalEntity"
>;

/**
 * Someone to tell, and how to word it for them: as the Counterparty, "you",
 * or as our staff, a team's members and Administrators alike, who are told
 * both sides' names, and the Legal Entity.
 */
interface Recipient {
  to: string;
  as: "counterparty" | "staff";
  /** Why an Administrator is told what a team with no members would be. */
  because?: string;
}

/** What a kind of Event says to one recipient. */
interface Said {
  subject: string;
  /** Its first letter is put in capitals. */
  body: string;
}

const transferSides = (direction: string): { from: Side; to: Side } =>
  direction === "out"
    ? { from: "operations_team", to: "counterparty" }
    : { from: "counterparty", to: "operations_team" };

const nameless: Record<string, string> = {
  worker: "a Worker",
  account: "an Account",
  payroll_provider: "a Payroll provider",
};

/**
 * A side's name. An id stands in for one whose Copy Files hadn't received
 * (`@poc/events`' README), which would tell nobody anything.
 */
function nameOf(side: Side, { counterparty, operationsTeam }: Sides): string {
  if (side === "counterparty") {
    const { type, id, name } = counterparty;
    return name === id ? (nameless[type] ?? "a Counterparty") : name;
  }
  if (operationsTeam === null) return "our staff";
  const { id, name } = operationsTeam;
  return name === id ? "an Operations team" : name;
}

/** Finds whom to tell at this moment, never whoever acted. */
function finder(users: UserLister, by: Author) {
  const actor = subscriberId(by.email);

  async function administrators(because?: string): Promise<Recipient[]> {
    const emails = await users.usersOf(platform, "administrator");
    return keys(emails, new Set([actor])).map((to) => ({
      to,
      as: "staff",
      because,
    }));
  }

  /** The emails of everyone on `side`, as keys, whoever acted included. */
  async function membersOf(side: Side, sides: Sides): Promise<string[]> {
    const { counterparty, operationsTeam } = sides;
    const object =
      side === "counterparty"
        ? `${counterparty.type}:${counterparty.id}`
        : operationsTeam && `operations_team:${operationsTeam.id}`;
    if (!object) return [];
    return keys(await users.usersOf(object, "can_exchange_files"), new Set());
  }

  /** One person on `side`, unless they acted. */
  const person = (email: string, side: Side): Recipient[] =>
    keys([email], new Set([actor])).map((to) => ({
      to,
      as: side === "counterparty" ? "counterparty" : "staff",
    }));

  /**
   * Everyone on `side`, less `toldApart`. Administrators instead when it's
   * ours and has no members at all, not when whoever acted is its only one.
   */
  async function everyoneOn(
    side: Side,
    sides: Sides,
    toldApart: string[] = [],
  ): Promise<Recipient[]> {
    const members = await membersOf(side, sides);
    if (side === "operations_team" && members.length === 0) {
      return administrators(
        sides.operationsTeam
          ? `${nameOf(side, sides)} has no members, so Administrators are told instead.`
          : "It has no Operations team, so Administrators are told instead.",
      );
    }
    const less = new Set(toldApart.map(subscriberId));
    return members
      .filter((email) => !less.has(email))
      .flatMap((email) => person(email, side));
  }

  return { administrators, membersOf, person, everyoneOn };
}

type Finder = ReturnType<typeof finder>;

/** "3 March 2027". */
export function day(date: string) {
  const { day, month, year } = parts(date);
  return `${day} ${month} ${year}`;
}

/** The words for a Transfer, as one recipient reads them. */
function transferWords({ transfer }: TransferDetail, as: Recipient["as"]) {
  const { fileCount } = transfer;
  const { from, to } = transferSides(transfer.direction);
  const called = (side: Side) => (as === side ? "you" : nameOf(side, transfer));
  const one = fileCount === 1;
  const files = one ? "1 file" : `${fileCount} files`;
  return {
    from: called(from),
    to: called(to),
    files,
    /** "the 2 files", "the file". */
    theFiles: one ? "the file" : `the ${files}`,
    /** "the 2 files UK Operations sent you". */
    sent: `${one ? "the file" : `the ${files}`} ${called(from)} sent ${called(to)}`,
    /** `one`'s word for one file, `many`'s for more. */
    number: (single: string, many: string) => (one ? single : many),
  };
}

type TransferWords = ReturnType<typeof transferWords>;

/** How one kind of Event is told. */
interface Telling<Detail> {
  workflow: FilesNotification["workflow"];
  /** Whom to tell. Someone found twice is told once, as the first. */
  whom: (detail: Detail, find: Finder) => Promise<Recipient[]>;
  say: (detail: Detail, recipient: Recipient) => Said;
  /** Where it opens: the record as it is by then, a Recalled one included. */
  opens: (detail: Detail, recipient: Recipient) => AppPage;
}

/** A Telling of a Transfer: `say` is given its words. */
function ofTransfer<Detail extends TransferDetail>({
  say,
  ...telling
}: {
  workflow: FilesNotification["workflow"];
  whom: (detail: Detail, find: Finder) => Promise<Recipient[]>;
  say: (words: TransferWords, detail: Detail, recipient: Recipient) => Said;
}): Telling<Detail> {
  return {
    ...telling,
    say: (detail, recipient) =>
      say(transferWords(detail, recipient.as), detail, recipient),
    // A Counterparty has one page, with no address for one Transfer.
    opens: ({ transferId }, { as }) =>
      as === "counterparty" ? yourFilesPage : transferPage(transferId),
  };
}

/** A Telling of a File request, for its Counterparty. */
const ofFileRequest = <Detail extends FileRequestDetail>(
  say: (team: string, detail: Detail) => Said,
): Telling<Detail> => ({
  workflow: filesChanged,
  whom: ({ fileRequest }, find) => find.everyoneOn("counterparty", fileRequest),
  say: (detail) => say(nameOf("operations_team", detail.fileRequest), detail),
  opens: () => yourFilesPage,
});

const sendingSide = ({ transfer }: TransferDetail, find: Finder) =>
  find.everyoneOn(transferSides(transfer.direction).from, transfer);

const receivingSide = (
  { transfer }: TransferDetail,
  find: Finder,
  toldApart?: string[],
) => find.everyoneOn(transferSides(transfer.direction).to, transfer, toldApart);

/** Its sender, while they're still on their side, which they open it as. */
async function senderOf(
  { transfer }: TransferDetail,
  { email }: { email: string },
  find: Finder,
): Promise<Recipient[]> {
  const { from } = transferSides(transfer.direction);
  const members = await find.membersOf(from, transfer);
  return members.includes(subscriberId(email)) ? find.person(email, from) : [];
}

type DetailOf<Type extends FilesEvent["detailType"]> =
  FilesEvent extends infer Each
    ? Each extends { detailType: infer Its; detail: infer Detail }
      ? Type extends Its
        ? Detail
        : never
      : never
    : never;

/** Nobody is told: only Files' own open pages hear it. */
const nobody = null;

/**
 * How each of Files' Events is told: ADR 0116's table.
 *
 * Nothing here may say what was sent. Only what's told to Administrators
 * alone may say that a Transfer is a Misdelivery (ADR 0115): its receiving
 * side is told that it was recalled, or to delete copies, and no more.
 */
const tellings: {
  [Type in FilesEvent["detailType"]]: Telling<DetailOf<Type>> | typeof nobody;
} = {
  [transferDetailTypes.available]: ofTransfer({
    workflow: filesChanged,
    whom: receivingSide,
    say: ({ from, to, files }, { transfer }) => ({
      subject: `Files from ${from}`,
      body: `${from} sent ${to} ${files}${transfer.fileRequestId ? ", answering a File request" : ""}.`,
    }),
  }),
  [transferDetailTypes.arrivedWithNoTeam]: ofTransfer({
    workflow: filesChanged,
    whom: (_, find) => find.administrators(),
    say: ({ from, files, number }) => ({
      subject: `Files from ${from} need a team`,
      body: `${from} sent us ${files}. Nobody else can see ${number("it", "them")} until you choose an Operations team.`,
    }),
  }),
  [transferDetailTypes.refused]: ofTransfer({
    workflow: filesChanged,
    whom: async (detail, find) => {
      const sender = await senderOf(detail, detail.sender, find);
      return sender.length > 0 ? sender : sendingSide(detail, find);
    },
    say: ({ sent, number }) => ({
      subject: "Files refused",
      body: `${sent} ${number("was", "were")} refused, and can’t be downloaded. Files says why.`,
    }),
  }),
  [transferDetailTypes.recalled]: ofTransfer({
    workflow: filesChanged,
    whom: async (detail, find) => [
      ...(await receivingSide(detail, find, detail.toldApart)),
      ...(detail.sender ? await senderOf(detail, detail.sender, find) : []),
    ],
    say: ({ sent, number }) => ({
      subject: "Files recalled",
      body: `${sent} ${number("was", "were")} recalled, and can’t be downloaded any more.`,
    }),
  }),
  [transferDetailTypes.erased]: ofTransfer({
    workflow: filesChanged,
    whom: async (detail, find) => [
      ...(await receivingSide(detail, find)),
      ...(await sendingSide(detail, find)),
    ],
    say: ({ sent }) => ({
      subject: "Files erased",
      body: `An Administrator erased ${sent}.`,
    }),
  }),
  [transferDetailTypes.givenToTeam]: ofTransfer({
    workflow: filesChanged,
    whom: ({ transfer }, find) => find.everyoneOn("operations_team", transfer),
    say: ({ files }, { by, transfer }) => {
      const team = nameOf("operations_team", transfer);
      const counterparty = nameOf("counterparty", transfer);
      const way = transfer.direction === "out" ? "sent to" : "from";
      return {
        subject: `Files for ${team}`,
        body: `${by.name} gave ${team} ${files} ${way} ${counterparty}.`,
      };
    },
  }),
  [transferDetailTypes.reported]: ofTransfer({
    workflow: filesCritical,
    whom: async (detail, find) => [
      ...(await sendingSide(detail, find)),
      ...(await find.administrators()),
    ],
    say: ({ from, to, theFiles, number }) => ({
      subject: "Files that may be a mistake",
      body: `${to} says ${theFiles} ${from} sent them ${number("isn’t", "aren’t")} for them. ${from === "you" ? "Say" : `${from} should say`} in Files whether ${number("it was", "they were")}.`,
    }),
  }),
  [transferDetailTypes.reportAnswered]: ofTransfer({
    workflow: filesCritical,
    whom: async (detail, find) => [
      ...(await receivingSide(detail, find)),
      ...(await find.administrators()),
    ],
    say: ({ from, to, theFiles, number }) => ({
      subject: "Files that aren’t a mistake",
      body: `${from} says ${theFiles} they sent ${to} ${number("is", "are")} meant for ${to}.`,
    }),
  }),
  [transferDetailTypes.misdelivered]: ofTransfer({
    workflow: filesCritical,
    whom: (_, find) => find.administrators(),
    say: ({ sent, number }, { by }) => ({
      subject: "A Misdelivery",
      body: `${by.name} says ${sent} ${number("was", "were")} a mistake, so it’s a Misdelivery. It may be a personal data breach.`,
    }),
  }),
  [transferDetailTypes.copiesToDelete]: ofTransfer({
    workflow: filesCritical,
    // Files asked who was still on that side as it announced it.
    whom: async ({ person, transfer }, find) =>
      find.person(person.email, transferSides(transfer.direction).to),
    say: ({ sent, number }) => ({
      subject: "Please delete your copies",
      body: `Please delete every copy you have of ${sent}, and don’t pass ${number("it", "any")} on. Then say so in Files.`,
    }),
  }),
  [transferDetailTypes.copiesNotConfirmed]: ofTransfer({
    workflow: filesCritical,
    whom: (_, find) => find.administrators(),
    say: ({ sent }, { by }) => ({
      subject: "Copies not confirmed as deleted",
      body: `${by.name} can’t confirm that they deleted their copies of ${sent}. Files says why.`,
    }),
  }),
  [transferDetailTypes.updated]: nobody,
  [fileRequestDetailTypes.made]: ofFileRequest((team, { fileRequest }) => ({
    subject: `${team} needs files from you`,
    body: `${team} asked you for files${fileRequest.dueOn ? `, due ${day(fileRequest.dueOn)}` : ""}.`,
  })),
  [fileRequestDetailTypes.edited]: ofFileRequest(
    (team, { dueOnMoved, fileRequest: { dueOn } }) => ({
      subject: `A File request from ${team} changed`,
      body: `${team} changed a File request it made to you.${
        dueOnMoved
          ? dueOn
            ? ` It’s now due ${day(dueOn)}.`
            : " It no longer has a due date."
          : ""
      }`,
    }),
  ),
  [fileRequestDetailTypes.cancelled]: ofFileRequest((team) => ({
    subject: `A File request from ${team} was cancelled`,
    body: `${team} cancelled a File request it made to you. You don’t need to send anything for it.`,
  })),
  [fileRequestDetailTypes.updated]: nobody,
  [filesReminderDetailTypes.fileRequestDueSoon]: ofFileRequest(
    (team, { fileRequest }) => ({
      subject: `Files for ${team} are due soon`,
      body: `The files ${team} asked you for are due ${day(fileRequest.dueOn!)}.`,
    }),
  ),
  // Our staff are chased for it as well, to complete it or ask again.
  [filesReminderDetailTypes.fileRequestOverdue]: {
    workflow: filesChanged,
    whom: async ({ fileRequest, answered }, find) => [
      ...(await find.everyoneOn("operations_team", fileRequest)),
      ...(answered ? [] : await find.everyoneOn("counterparty", fileRequest)),
    ],
    say: ({ fileRequest }, { as }) => {
      const team = nameOf("operations_team", fileRequest);
      const counterparty = nameOf("counterparty", fileRequest);
      const [subject, asked] =
        as === "counterparty"
          ? [`Files for ${team} are overdue`, "you"]
          : [`A File request to ${counterparty} is overdue`, counterparty];
      return {
        subject,
        body: `The files ${team} asked ${asked} for were due ${day(fileRequest.dueOn!)}.`,
      };
    },
    opens: ({ fileRequestId }, { as }) =>
      as === "counterparty" ? yourFilesPage : fileRequestPage(fileRequestId),
  },
  [filesReminderDetailTypes.transferExpiring]: ofTransfer({
    workflow: filesChanged,
    whom: async (detail, find) => [
      ...(await receivingSide(detail, find)),
      ...(await senderOf(detail, detail.sender, find)),
    ],
    say: ({ sent, number }, { transfer }) => ({
      subject: "Files about to expire",
      body: `Nobody has collected ${sent}. ${number("It", "They")} can be downloaded until ${day(transfer.expiresOn)}.`,
    }),
  }),
  [filesReminderDetailTypes.reportUnanswered]: ofTransfer({
    workflow: filesCritical,
    whom: async (detail, find) => [
      ...(await sendingSide(detail, find)),
      ...(await find.administrators()),
    ],
    say: ({ from, to, theFiles, number }) => ({
      subject: "Files that may be a mistake need an answer",
      body: `${to} said ${theFiles} ${from} sent them ${number("isn’t", "aren’t")} for them, and nobody has answered. ${from === "you" ? "Say" : `${from} should say`} in Files whether ${number("it was", "they were")}.`,
    }),
  }),
  [filesReminderDetailTypes.copiesUnanswered]: ofTransfer({
    workflow: filesCritical,
    // Files asked who was still on that side as it announced it.
    whom: async ({ person, transfer }, find) =>
      find.person(person.email, transferSides(transfer.direction).to),
    say: ({ sent, number }) => ({
      subject: "Have you deleted your copies?",
      body: `We asked you to delete every copy you have of ${sent}, and you haven’t said whether you did. Please delete them, and don’t pass ${number("it", "any")} on. Then say so in Files.`,
    }),
  }),
};

const capitalised = (text: string) => text[0]!.toUpperCase() + text.slice(1);

/** The Legal Entity it's about, which only our staff are told. */
function aboutLegalEntity(detail: FilesEvent["detail"]) {
  const about =
    "transfer" in detail
      ? detail.transfer.legalEntity
      : "fileRequest" in detail
        ? detail.fileRequest.legalEntity
        : null;
  return about && about.name !== about.id
    ? `Legal Entity: ${about.name}.`
    : undefined;
}

/**
 * The Notifications one of Files' Events makes, one for each User told. None
 * for one it doesn't know, which Files may announce before the Inbox does.
 * Throws whatever FGA throws, so the Event is retried.
 */
export async function filesNotifications(
  event: FilesEvent,
  users: UserLister,
): Promise<FilesNotification[]> {
  // `event`'s own Telling, whose detail is `event`'s.
  const telling = tellings[event.detailType] as
    Telling<FilesEvent["detail"]> | null | undefined;
  if (!telling) return [];
  const { detail } = event;
  const found = await telling.whom(detail, finder(users, detail.by));
  const told = new Map<string, FilesNotification>();
  for (const recipient of found) {
    const { to, as, because } = recipient;
    if (told.has(to)) continue;
    const { subject, body } = telling.say(detail, recipient);
    const { app, to: path } = telling.opens(detail, recipient);
    told.set(to, {
      workflow: telling.workflow,
      to,
      subject: capitalised(subject),
      body: [
        capitalised(body),
        as === "staff" ? aboutLegalEntity(detail) : undefined,
        because,
      ]
        .filter(Boolean)
        .join(" "),
      data: { app, path },
    });
  }
  return [...told.values()];
}

import {
  ArrowUturnLeftIcon,
  CheckCircleIcon,
  ClockIcon,
  DocumentIcon,
  ExclamationTriangleIcon,
  TrashIcon,
} from "@heroicons/react/16/solid";
import { useNudges } from "@poc/nudge/react-router";
import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { Badge } from "@poc/ui/components/badge";
import { formatDate } from "@poc/ui/lib/date";
import { data } from "react-router";

import { EraseTransfer } from "../components/erase";
import {
  AnswerReport,
  DeleteCopies,
  MarkMisdelivery,
  ReportTransfer,
} from "../components/mistakes";
import { Fact } from "../components/fact";
import { FileDownload } from "../components/file-download";
import { GiveTeam } from "../components/give-team";
import { RecallTransfer } from "../components/recall-transfer";
import {
  LegalEntityName,
  OperationsTeamName,
} from "../components/record-names";
import { CounterpartyLink, RecordLink } from "../components/record-link";
import { TransferStatusBadge } from "../components/transfer-status-badge";
import type { Transfer as TransferRecord } from "../data/files.server";
import { fileKindLabel, kindsText } from "../lib/file-kinds";
import { fileRequestPath } from "../lib/file-requests";
import { askFiles } from "../lib/files-data.server";
import { type GiveTeamAnswer, giveTeamSchema } from "../lib/giving-team";
import { jsonOf } from "../lib/json-request.server";
import { recallReasons } from "../lib/recalling";
import {
  counterpartyTypes,
  fileRefusals,
  sizeText,
  type TransferStatus,
  transferStatuses,
} from "../lib/transfers";
import { ukTimeText } from "../lib/uk-time";

import type { Route } from "./+types/transfer";

/** The Transfer, or Not found when the User may not see it. */
export async function loader({ params, context }: Route.LoaderArgs) {
  const transfer = await askFiles(context, (files) =>
    files.readTransfer(params.transferId),
  );
  if (!transfer) throw data(null, { status: 404 });
  return { transfer };
}

/** Gives it to an Operations team, for an Administrator. */
export async function action({
  params,
  request,
  context,
}: Route.ActionArgs): Promise<GiveTeamAnswer> {
  const { operationsTeamId } = await jsonOf(request, giveTeamSchema);
  const given = await askFiles(context, (files) =>
    files.giveTeam(params.transferId, operationsTeamId),
  );
  return { failure: given.ok ? undefined : given.failure };
}

/**
 * Never the Transfer's own title: the Shell gives the page's to the
 * Assistant and to Trails (ADR 0117).
 */
export const meta = () => [{ title: "Transfer" }];

/**
 * A Transfer's page: what its status means, its message, its files and what
 * happened on the left, and the facts about it on the right.
 */
export default function Transfer({ loaderData }: Route.ComponentProps) {
  const { transfer } = loaderData;
  // What anyone else does to it, or the scanner says, shows as it happens.
  useNudges({ kinds: ["transfer"], id: transfer.id });
  const { counterparty, operationsTeam } = transfer;
  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-semibold">
          {transfer.title ?? kindsText(transfer.files.map(({ kind }) => kind))}
        </h2>
        <TransferStatusBadge
          status={transfer.status}
          collected={transfer.collected}
          reported={transfer.reported}
          misdelivery={transfer.misdelivery !== null}
        />
        <div className="ml-auto flex flex-wrap gap-2">
          {transfer.erasable && (
            <EraseTransfer
              id={transfer.id}
              answers={transfer.fileRequest !== null}
            />
          )}
          {transfer.recallable && (
            <RecallTransfer
              id={transfer.id}
              side="operations_team"
              to={counterparty.name}
            />
          )}
          {transfer.reportable && (
            <ReportTransfer
              id={transfer.id}
              side="operations_team"
              from={counterparty.name}
            />
          )}
          {transfer.markable && (
            <MarkMisdelivery
              id={transfer.id}
              side="operations_team"
              to={counterparty.name}
            />
          )}
        </div>
      </header>
      <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {transfer.ownCopies && (
            <DeleteCopies
              id={transfer.id}
              side="operations_team"
              answer={transfer.ownCopies.answer}
            />
          )}
          <Reported transfer={transfer} />
          <Notice transfer={transfer} />
          <Marked transfer={transfer} />
          {transfer.message && (
            <blockquote className="border-l-2 pl-3 text-sm whitespace-pre-wrap">
              {transfer.message}
            </blockquote>
          )}
          <FileList transfer={transfer} />
          <CopiesToDelete transfer={transfer} />
          <Downloads transfer={transfer} />
          <WhatHappened transfer={transfer} />
        </div>
        <dl className="flex flex-col gap-4 text-sm lg:border-l lg:pl-6">
          <Fact label={transfer.direction === "out" ? "To" : "From"}>
            <CounterpartyLink counterparty={counterparty} />
            <span className="block text-muted-foreground">
              {counterpartyTypes[counterparty.type]}
            </span>
          </Fact>
          <Fact label="Sent">
            {ukTimeText(transfer.sentAt)} by {transfer.sentBy.name}
          </Fact>
          {transfer.fileRequest && (
            <Fact label="Answers">
              <RecordLink to={fileRequestPath(transfer.fileRequest.id)}>
                {transfer.fileRequest.title ?? "A file request"}
              </RecordLink>
            </Fact>
          )}
          <Fact label="Legal entity">
            <LegalEntityName legalEntity={transfer.legalEntity} />
          </Fact>
          <Fact label="Operations team">
            <OperationsTeamName operationsTeam={operationsTeam} />
            {transfer.teamChoices && (
              <GiveTeam
                // Starts again once it has been given.
                key={operationsTeam?.id}
                teams={transfer.teamChoices.filter(
                  ({ id }) => id !== operationsTeam?.id,
                )}
                moves={operationsTeam !== null}
              />
            )}
          </Fact>
          <Fact label="Expires">{formatDate(transfer.expiresOn)}</Fact>
        </dl>
      </div>
    </article>
  );
}

/** What the Transfer's status means for whoever is reading, if anything. */
function Notice({ transfer }: { transfer: TransferRecord }) {
  const { status, direction, counterparty } = transfer;
  switch (status) {
    case "checking":
      return (
        <Alert>
          <ClockIcon aria-hidden className="size-4" />
          <AlertTitle>We’re checking these files</AlertTitle>
          <AlertDescription>
            This takes a few minutes, and you can leave this page.
            {direction === "out" && ` ${counterparty.name} can’t see them yet.`}
          </AlertDescription>
        </Alert>
      );
    case "refused":
      return <Refused transfer={transfer} />;
    case "recalled":
      return <Recalled transfer={transfer} />;
    case "erased":
      return <Erased transfer={transfer} />;
    default:
      return null;
  }
}

/** That its receiving side says it isn't for them, or what was answered. */
function Reported({
  transfer: { id, status, direction, counterparty, reported, ...transfer },
}: {
  transfer: TransferRecord;
}) {
  const [report] = transfer.reports;
  if (!report) return null;
  if (reported) {
    const { answerable } = transfer;
    return (
      <Alert variant={answerable ? "destructive" : "default"}>
        <ExclamationTriangleIcon aria-hidden className="size-4" />
        <AlertTitle>
          {direction === "out"
            ? `${report.by.name} says this isn’t for them`
            : "Reported as not for this team"}
        </AlertTitle>
        <AlertDescription>
          <Written note={report.note} />
          <p>
            {direction === "out"
              ? `Reported ${ukTimeText(report.at)}. ${counterparty.name} can’t download it until it’s answered. A mistake may have to be reported within 72 hours.`
              : `${report.by.name} reported it ${ukTimeText(report.at)}. Our side can’t download it until ${counterparty.name} answers.`}
          </p>
          {answerable && (
            <div className="mt-2 text-foreground">
              <AnswerReport
                id={id}
                side="operations_team"
                to={counterparty.name}
                ended={status !== "available"}
              />
            </div>
          )}
        </AlertDescription>
      </Alert>
    );
  }
  if (report.answer?.said !== "right") return null;
  return (
    <Alert>
      <CheckCircleIcon aria-hidden className="size-4" />
      <AlertTitle>{report.answer.by.name} says this is right</AlertTitle>
      <AlertDescription>
        <Written note={report.answer.note} />
        <p>
          {report.by.name} had reported it {ukTimeText(report.at)}.
        </p>
        <Written note={report.note} />
      </AlertDescription>
    </Alert>
  );
}

/** That one which had ended was a mistake: a recall says so by itself. */
function Marked({
  transfer: { status, direction, title, counterparty, recall, misdelivery },
}: {
  transfer: TransferRecord;
}) {
  // Hidden from its receiving side, and not by a recall.
  if (title === null && status === "expired") {
    return (
      <Alert>
        <ArrowUturnLeftIcon aria-hidden className="size-4" />
        <AlertTitle>{counterparty.name} has taken this back</AlertTitle>
        <AlertDescription>
          Its title and file names are hidden.
        </AlertDescription>
      </Alert>
    );
  }
  // One recalled as no longer needed may be marked since.
  if (!misdelivery || recall?.reason === misdelivery.reason) return null;
  return (
    <Alert>
      <ExclamationTriangleIcon aria-hidden className="size-4" />
      <AlertTitle>
        {direction === "out"
          ? "This was a mistake"
          : `${counterparty.name} says this was a mistake`}
      </AlertTitle>
      <AlertDescription>
        <p>{recallReasons[misdelivery.reason]}</p>
        <Written note={misdelivery.note} />
        <p>
          Marked {ukTimeText(misdelivery.at)} by {misdelivery.by.name}.
        </p>
      </AlertDescription>
    </Alert>
  );
}

const Written = ({ note }: { note: string | null }) =>
  note && <p className="break-words whitespace-pre-wrap">{note}</p>;

/** Who downloaded a Misdelivery, and what they've said of their copies. */
function CopiesToDelete({
  transfer: { copies },
}: {
  transfer: TransferRecord;
}) {
  if (!copies) return null;
  return (
    <section aria-labelledby="copies" className="flex flex-col gap-2">
      <h3 id="copies" className="font-medium">
        Copies to be deleted
      </h3>
      {copies.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nobody downloaded it, but they could have seen its title and file
          names.
        </p>
      ) : (
        <ul className="divide-y rounded-md border text-sm">
          {copies.map(({ person, answer }) => (
            <li
              key={person.id}
              className="flex flex-wrap items-center gap-3 px-3 py-2.5"
            >
              <span className="min-w-0 flex-1 break-words">
                <span className="block font-medium">{person.name}</span>
                <span className="block text-muted-foreground">
                  {person.email}
                </span>
                {answer?.note && (
                  <span className="block whitespace-pre-wrap">
                    {answer.note}
                  </span>
                )}
              </span>
              {!answer ? (
                <Badge variant="outline">Hasn’t answered</Badge>
              ) : (
                <>
                  <span className="text-muted-foreground">
                    {ukTimeText(answer.at)}
                  </span>
                  {answer.confirmed ? (
                    <Badge variant="secondary">Says deleted</Badge>
                  ) : (
                    <Badge variant="destructive">Can’t confirm</Badge>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Why it was taken back, or, to those it was to, what is left to see. */
function Recalled({
  transfer: { direction, counterparty, recall, changes },
}: {
  transfer: TransferRecord;
}) {
  const wasAvailable = changes.some(
    ({ after }) => after.status === "available",
  );
  return (
    <Alert>
      <ArrowUturnLeftIcon aria-hidden className="size-4" />
      <AlertTitle>
        {direction === "out"
          ? "This transfer was recalled"
          : `${counterparty.name} recalled this transfer`}
      </AlertTitle>
      <AlertDescription>
        {recall && (
          <>
            <p>{recallReasons[recall.reason]}</p>
            {recall.note && (
              <p className="break-words whitespace-pre-wrap">{recall.note}</p>
            )}
          </>
        )}
        <p>
          We deleted its files and message.{" "}
          {!recall
            ? "Its title and file names are hidden."
            : direction === "in"
              ? "Only Administrators can still see its title, file names and why."
              : wasAvailable
                ? `${counterparty.name} can see that it was recalled, but not its title, file names or why.`
                : `${counterparty.name} never saw it.`}
        </p>
      </AlertDescription>
    </Alert>
  );
}

/** What an Administrator took away, and why. */
function Erased({
  transfer: { eraseReason, recall },
}: {
  transfer: TransferRecord;
}) {
  return (
    <Alert>
      <TrashIcon aria-hidden className="size-4" />
      <AlertTitle>This transfer was erased</AlertTitle>
      <AlertDescription>
        <p className="break-words whitespace-pre-wrap">{eraseReason}</p>
        <p>
          An Administrator removed its files, message, title and file names for
          good. Only our staff can see why.
        </p>
        {recall && (
          <p>It had been recalled first: {recallReasons[recall.reason]}.</p>
        )}
      </AlertDescription>
    </Alert>
  );
}

/** Which files had it Refused, why, and what to do about it. */
function Refused({
  transfer: { direction, counterparty, files },
}: {
  transfer: TransferRecord;
}) {
  return (
    <Alert variant="destructive">
      <ExclamationTriangleIcon aria-hidden className="size-4" />
      <AlertTitle>These files weren’t accepted</AlertTitle>
      <AlertDescription>
        <ul className="flex flex-col gap-1">
          {files.map(
            ({ id, name, refusal, malware }) =>
              refusal && (
                <li key={id}>
                  <span className="font-medium break-words">{name}</span>:{" "}
                  {fileRefusals[refusal]}
                  {malware && ` The scanner calls it ${malware}.`}
                </li>
              ),
          )}
        </ul>
        <p>
          {direction === "out"
            ? `We deleted every file, and ${counterparty.name} hasn’t received any of them. Once that’s put right, send them all again.`
            : `We deleted every file, so none of them reached you. Ask ${counterparty.name} to send them all again if you need them.`}
        </p>
      </AlertDescription>
    </Alert>
  );
}

function FileList({ transfer }: { transfer: TransferRecord }) {
  return (
    <section aria-labelledby="files" className="flex flex-col gap-2">
      <h3 id="files" className="font-medium">
        Files
      </h3>
      <ul className="divide-y rounded-md border">
        {transfer.files.map((file) => (
          <li
            key={file.id}
            className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm"
          >
            <DocumentIcon
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">
                {file.name ??
                  (transfer.status === "erased"
                    ? "File name erased"
                    : "File name hidden")}
              </span>
              <span className="text-muted-foreground">
                {fileKindLabel(file.kind)}
                {file.size !== null && ` · ${sizeText(file.size)}`}
                {collectedText(transfer, file)}
              </span>
            </span>
            {/* This page is our staff's: they act as the team, whoever else
                they are. */}
            <FileDownload
              file={{ id: file.id, name: file.name ?? "this file" }}
              side="operations_team"
              offered={transfer.downloadable}
            />
          </li>
        ))}
      </ul>
      {!transfer.opens &&
        transfer.status !== "recalled" &&
        transfer.status !== "erased" && (
          <p className="text-sm text-muted-foreground">
            {transfer.operationsTeam
              ? `Only members of ${transfer.operationsTeam.name} can read the message or download the files.`
              : "Nobody on our side can read the message or download the files until it has an operations team."}
          </p>
        )}
    </section>
  );
}

/** When the side it's to first downloaded a file, once it could. */
function collectedText(
  { status }: TransferRecord,
  { collectedAt }: TransferRecord["files"][number],
) {
  if (collectedAt) return ` · Collected ${ukTimeText(collectedAt)}`;
  return status === "available" || status === "expired"
    ? " · Not collected"
    : "";
}

/** Who has downloaded which file, newest first, once anyone could. */
function Downloads({ transfer }: { transfer: TransferRecord }) {
  const { status, files, downloads, operationsTeam, counterparty } = transfer;
  if (downloads.length === 0 && status !== "available") return null;
  const names = new Map(files.map(({ id, name }) => [id, name]));
  return (
    <section aria-labelledby="downloads" className="flex flex-col gap-2">
      <h3 id="downloads" className="font-medium">
        Downloads
      </h3>
      {downloads.length === 0 ? (
        <p className="text-sm text-muted-foreground">No downloads yet.</p>
      ) : (
        <ul className="divide-y rounded-md border text-sm">
          {downloads.map(({ id, fileId, at, side, by, from }) => (
            <li key={id} className="px-3 py-2.5">
              <span className="flex flex-wrap justify-between gap-x-3">
                <span className="min-w-0 break-words">
                  {by.name} downloaded {names.get(fileId) ?? "a file"}
                </span>
                <span className="text-muted-foreground">{ukTimeText(at)}</span>
              </span>
              <span className="block text-muted-foreground">
                {by.email} ·{" "}
                {side === "operations_team"
                  ? (operationsTeam?.name ?? "Operations team")
                  : counterparty.name}
              </span>
              {from && (
                <span className="block break-words text-muted-foreground">
                  {from.networkAddress ?? "No network address"} ·{" "}
                  {from.browser ?? "No browser"}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The Transfer's History in words, oldest first. */
function WhatHappened({ transfer }: { transfer: TransferRecord }) {
  return (
    <section aria-labelledby="what-happened" className="flex flex-col gap-2">
      <h3 id="what-happened" className="font-medium">
        What happened
      </h3>
      <ol className="flex flex-col gap-2 border-l pl-4 text-sm">
        {[...transfer.changes].reverse().map((change) => (
          <li key={change.id} className="flex flex-wrap gap-x-3">
            <span className="w-40 text-muted-foreground">
              {ukTimeText(change.at)}
            </span>
            {whatChanged(change)}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** One Change in words: a status it moved to by itself names nobody. */
function whatChanged({
  kind,
  by,
  after,
  givenTo,
}: TransferRecord["changes"][number]) {
  if (kind === "added") return `Sent by ${by.name}`;
  if (givenTo) return `Given to ${givenTo} by ${by.name}`;
  const status = after.status as TransferStatus | undefined;
  if (after.reported) return `Reported by ${by.name}`;
  if (after.reported === false && !after.misdelivery && !status) {
    return `Said to be right by ${by.name}`;
  }
  if (after.misdelivery && !status) {
    return `Marked as a misdelivery by ${by.name}`;
  }
  if (status === "available" || status === "refused" || status === "expired") {
    return transferStatuses[status];
  }
  return `${status ? transferStatuses[status] : "Changed"} by ${by.name}`;
}

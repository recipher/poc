import { DocumentIcon } from "@heroicons/react/16/solid";
import { ArrowDownTrayIcon } from "@heroicons/react/20/solid";
import { useNudges } from "@poc/nudge/react-router";
import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { DetailList } from "@poc/ui/components/detail-list";
import { Moment } from "@poc/ui/components/moment";
import { formatDate } from "@poc/ui/lib/date";
import { NothingYet } from "@poc/ui/patterns/empty-state";
import { RecordHeader } from "@poc/ui/patterns/record-header";
import { data } from "react-router";

import { BackToList } from "../components/back-to";
import { CopiesList } from "../components/copies-list";
import { EraseTransfer } from "../components/erase";
import {
  AnswerReport,
  DeleteCopies,
  MarkMisdelivery,
  ReportTransfer,
} from "../components/mistakes";
import { FileDownload } from "../components/file-download";
import { GiveTeam } from "../components/give-team";
import { TransferNotFound } from "../components/not-found";
import { RecordBasisLink } from "../components/record-basis-link";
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
import { downloadNoun } from "../lib/nouns";
import { recallReasons } from "../lib/recalling";
import { useAdministrator } from "../lib/staff-pages";
import {
  counterpartyTypes,
  fileRefusals,
  sizeText,
  type TransferStatus,
  transferStatuses,
} from "../lib/transfers";
import { givenToast } from "../lib/files-toasts";
import { toastSave } from "../lib/toast-save";

import type { Route } from "./+types/transfer";

export async function loader({ params, context }: Route.LoaderArgs) {
  const transfer = await askFiles(context, (files) =>
    files.readTransfer(params.transferId),
  );
  if (!transfer) throw data(null, { status: 404 });
  return { transfer };
}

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

export async function clientAction({ serverAction }: Route.ClientActionArgs) {
  return toastSave(serverAction, givenToast);
}

/**
 * Never the Transfer's own title: the Shell gives the page's to the
 * Assistant and to Trails (ADR 0117).
 */
export const meta = () => [{ title: "Transfer" }];

export const ErrorBoundary = TransferNotFound;

export default function Transfer({ loaderData }: Route.ComponentProps) {
  const { transfer } = loaderData;
  // What anyone else does to it, or the scanner says, shows as it happens.
  useNudges({ kinds: ["transfer"], id: transfer.id });
  const { counterparty, operationsTeam } = transfer;
  return (
    <article className="flex flex-col gap-6">
      <BackToList />
      <RecordHeader
        title={
          <span className="wrap-anywhere">
            {transfer.title ??
              kindsText(transfer.files.map(({ kind }) => kind))}
          </span>
        }
        badges={
          <TransferStatusBadge
            status={transfer.status}
            collected={transfer.collected}
            reported={transfer.reported}
            misdelivery={transfer.misdelivery !== null}
          />
        }
        actions={
          <div className="flex gap-2">
            {transfer.erasable && (
              <EraseTransfer
                id={transfer.id}
                answers={transfer.fileRequest !== null}
                misdelivery={transfer.misdelivery !== null}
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
                erased={transfer.status === "erased"}
              />
            )}
          </div>
        }
        details={[]}
      />
      <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {transfer.ownCopies && (
            <DeleteCopies
              id={transfer.id}
              side="operations_team"
              answer={transfer.ownCopies.answer}
              erased={transfer.status === "erased"}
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
        <div className="lg:border-l lg:pl-6">
          <DetailList
            details={[
              {
                label: transfer.direction === "out" ? "To" : "From",
                value: (
                  <>
                    <CounterpartyLink counterparty={counterparty} />
                    <span className="block text-muted-foreground">
                      {counterpartyTypes[counterparty.type]}
                    </span>
                  </>
                ),
              },
              {
                label: "Sent",
                value: (
                  <>
                    <Moment at={transfer.sentAt} uk /> by {transfer.sentBy.name}
                  </>
                ),
              },
              ...(transfer.fileRequest
                ? [
                    {
                      label: "Answers",
                      value: (
                        <RecordLink
                          to={fileRequestPath(transfer.fileRequest.id)}
                        >
                          {transfer.fileRequest.title ?? "A File request"}
                        </RecordLink>
                      ),
                    },
                  ]
                : []),
              {
                label: "Legal Entity",
                value: <LegalEntityName legalEntity={transfer.legalEntity} />,
              },
              {
                label: "Operations team",
                value: (
                  <>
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
                  </>
                ),
              },
              { label: "Expires", value: formatDate(transfer.expiresOn) },
            ]}
          />
        </div>
      </div>
    </article>
  );
}

function Notice({ transfer }: { transfer: TransferRecord }) {
  const { status, direction, counterparty } = transfer;
  const administrator = useAdministrator();
  switch (status) {
    case "checking":
      return (
        <Alert role="note">
          <AlertTitle>We’re checking these files</AlertTitle>
          <AlertDescription>
            This takes a few minutes, and you can leave this page.
            {direction === "out" && ` ${counterparty.name} can’t see them yet.`}
          </AlertDescription>
        </Alert>
      );
    case "available":
      return (
        transfer.needsOverseasBasis && (
          <Alert tone="warning" role="note">
            <AlertTitle>
              {counterparty.name} can’t download these files for now
            </AlertTitle>
            <AlertDescription>
              <p>
                It’s outside the UK and has no Overseas basis in force. An
                Administrator can record one, and it can download them again
                until they expire.
              </p>
              {administrator && (
                <RecordBasisLink payrollProviderId={counterparty.id} />
              )}
            </AlertDescription>
          </Alert>
        )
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
      <Alert tone={answerable ? "critical" : "warning"} role="note">
        <AlertTitle>
          {direction === "out"
            ? `${report.by.name} says this isn’t for them`
            : "Reported as not for this team"}
        </AlertTitle>
        <AlertDescription>
          <Written note={report.note} />
          <p>
            {direction === "out" ? "Reported" : `${report.by.name} reported it`}{" "}
            <Moment at={report.at} uk />.{" "}
            {direction === "out"
              ? `${counterparty.name} can’t download it until it’s answered. A mistake may have to be reported within 72 hours.`
              : `Our side can’t download it until ${counterparty.name} answers.`}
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
    <Alert role="note">
      <AlertTitle>{report.answer.by.name} says this is right</AlertTitle>
      <AlertDescription>
        <Written note={report.answer.note} />
        <p>
          {report.by.name} had reported it <Moment at={report.at} uk />.
        </p>
        <Written note={report.note} />
      </AlertDescription>
    </Alert>
  );
}

function Marked({
  transfer: { status, direction, title, counterparty, recall, misdelivery },
}: {
  transfer: TransferRecord;
}) {
  // Hidden from its receiving side, and not by a recall.
  if (title === null && status === "expired") {
    return (
      <Alert role="note">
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
    <Alert tone="warning" role="note">
      <AlertTitle>
        {direction === "out"
          ? "This was a mistake"
          : `${counterparty.name} says this was a mistake`}
      </AlertTitle>
      <AlertDescription>
        <p>{recallReasons[misdelivery.reason]}</p>
        <Written note={misdelivery.note} />
        <p>
          Marked <Moment at={misdelivery.at} uk /> by {misdelivery.by.name}.
        </p>
      </AlertDescription>
    </Alert>
  );
}

const Written = ({ note }: { note: string | null }) =>
  note && <p className="break-words whitespace-pre-wrap">{note}</p>;

function CopiesToDelete({
  transfer: { id, status, copies, settles },
}: {
  transfer: TransferRecord;
}) {
  if (!copies) return null;
  return (
    <section aria-labelledby="copies" className="flex flex-col gap-2">
      <h3 id="copies" className="font-medium">
        Copies to be deleted
      </h3>
      <CopiesList
        id={id}
        copies={copies}
        settles={settles}
        erased={status === "erased"}
      />
    </section>
  );
}

function Recalled({
  transfer: { direction, counterparty, recall, changes },
}: {
  transfer: TransferRecord;
}) {
  const wasAvailable = changes.some(
    ({ after }) => after.status === "available",
  );
  return (
    <Alert role="note">
      <AlertTitle>
        {direction === "out"
          ? "This Transfer was Recalled"
          : `${counterparty.name} recalled this Transfer`}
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
                ? `${counterparty.name} can see that it was Recalled, but not its title, file names or why.`
                : `${counterparty.name} never saw it.`}
        </p>
      </AlertDescription>
    </Alert>
  );
}

function Erased({
  transfer: { eraseReason, recall },
}: {
  transfer: TransferRecord;
}) {
  return (
    <Alert role="note">
      <AlertTitle>This Transfer was Erased</AlertTitle>
      <AlertDescription>
        <p className="break-words whitespace-pre-wrap">{eraseReason}</p>
        <p>
          An Administrator removed its files, message, title and file names for
          good. Only our staff can see why.
        </p>
        {recall && (
          <p>It had been Recalled first: {recallReasons[recall.reason]}.</p>
        )}
      </AlertDescription>
    </Alert>
  );
}

function Refused({
  transfer: { direction, counterparty, files },
}: {
  transfer: TransferRecord;
}) {
  return (
    <Alert tone="critical" role="note">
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
              : "Nobody on our side can read the message or download the files until it has an Operations team."}
          </p>
        )}
    </section>
  );
}

function collectedText(
  { status }: TransferRecord,
  { collectedAt }: TransferRecord["files"][number],
) {
  if (collectedAt) {
    return (
      <>
        {" "}
        · Collected <Moment at={collectedAt} uk />
      </>
    );
  }
  return status === "available" || status === "expired"
    ? " · Not Collected"
    : "";
}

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
        <NothingYet icon={ArrowDownTrayIcon} noun={downloadNoun} />
      ) : (
        <ul className="divide-y rounded-md border text-sm">
          {downloads.map(({ id, fileId, at, side, by, from }) => (
            <li key={id} className="px-3 py-2.5">
              <span className="flex flex-wrap justify-between gap-x-3">
                <span className="min-w-0 break-words">
                  {by.name} downloaded {names.get(fileId) ?? "a file"}
                </span>
                <Moment at={at} uk className="text-muted-foreground" />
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

function WhatHappened({ transfer }: { transfer: TransferRecord }) {
  return (
    <section aria-labelledby="what-happened" className="flex flex-col gap-2">
      <h3 id="what-happened" className="font-medium">
        What happened
      </h3>
      <ol className="flex flex-col gap-2 border-l pl-4 text-sm">
        {[...transfer.changes].reverse().map((change) => (
          <li key={change.id} className="flex flex-wrap gap-x-3">
            <Moment at={change.at} uk className="w-52 text-muted-foreground" />
            {whatChanged(change)}
          </li>
        ))}
      </ol>
    </section>
  );
}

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
    return `Marked as a Misdelivery by ${by.name}`;
  }
  if (status === "available" || status === "refused" || status === "expired") {
    return transferStatuses[status];
  }
  return `${status ? transferStatuses[status] : "Changed"} by ${by.name}`;
}

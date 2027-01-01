import { DocumentIcon } from "@heroicons/react/16/solid";
import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { Moment } from "@poc/ui/components/moment";
import { formatDate } from "@poc/ui/lib/date";
import { useId } from "react";

import type { OwnTransfer as OwnTransferRecord } from "../data/files.server";
import { fileKindLabel, kindsText } from "../lib/file-kinds";
import { recallReasons } from "../lib/recalling";
import { fileRefusals, sizeText, transferStatuses } from "../lib/transfers";
import { ourName } from "../lib/your-files";
import { FileDownload } from "./file-download";
import { AnswerReport, MarkMisdelivery, ReportTransfer } from "./mistakes";
import { RecallTransfer } from "./recall-transfer";
import { TransferStatusBadge } from "./transfer-status-badge";

export function OwnTransfer({
  transfer,
  named,
}: {
  transfer: OwnTransferRecord;
  named: boolean;
}) {
  const id = useId();
  const { status, operationsTeam, sentBy, title, files, moves, downloads } =
    transfer;
  const us = ourName(operationsTeam);
  const names = new Map(files.map((file) => [file.id, file.name]));
  return (
    <article
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={id} className="font-medium break-words">
            {title ?? kindsText(files.map(({ kind }) => kind))}
          </h3>
          <p className="text-sm text-muted-foreground">
            {sentBy === null ? `From ${us}` : `To ${us}, sent by ${sentBy}`} ·{" "}
            <Moment at={transfer.sentAt} uk />
          </p>
          {(named || transfer.legalEntity) && (
            <p className="text-sm text-muted-foreground">
              {[
                named && `For ${transfer.counterparty.name}`,
                transfer.legalEntity && `About ${transfer.legalEntity}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
        <TransferStatusBadge
          status={status}
          collected={transfer.collected}
          reported={transfer.reported}
          misdelivery={transfer.misdelivery !== null}
        />
      </header>
      {status === "checking" && (
        <Alert role="note">
          <AlertTitle>We’re checking these files</AlertTitle>
          <AlertDescription>
            This takes a few minutes, and you can leave this page.
          </AlertDescription>
        </Alert>
      )}
      {status === "refused" && (
        <Alert tone="critical" role="note">
          <AlertTitle>These files weren’t accepted</AlertTitle>
          <AlertDescription>
            <ul>
              {files.map(
                ({ id, name, refusal }) =>
                  refusal && (
                    <li key={id}>
                      <span className="font-medium break-words">{name}</span>:{" "}
                      {fileRefusals[refusal]}
                    </li>
                  ),
              )}
            </ul>
            <p>
              We deleted every file, and none of them arrived. Once that’s put
              right, send them all again.
            </p>
          </AlertDescription>
        </Alert>
      )}
      {status === "erased" && (
        <Alert role="note">
          <AlertTitle>This Transfer was Erased</AlertTitle>
          <AlertDescription>
            We removed its files, message, title and file names for good.
          </AlertDescription>
        </Alert>
      )}
      {transfer.recall && (
        <Alert role="note">
          <AlertTitle>This Transfer was Recalled</AlertTitle>
          <AlertDescription>
            <p>{recallReasons[transfer.recall.reason]}</p>
            {transfer.recall.note && (
              <p className="break-words whitespace-pre-wrap">
                {transfer.recall.note}
              </p>
            )}
            {transfer.recall.reason === transfer.misdelivery?.reason && (
              <CopiesLeft copies={transfer.copies} />
            )}
          </AlertDescription>
        </Alert>
      )}
      <Mistake transfer={transfer} us={us} />
      {transfer.needsOverseasBasis && (
        <Alert role="note">
          <AlertTitle>You can’t download these files for now</AlertTitle>
          <AlertDescription>
            {`We have no current legal basis on record for sending files to ${transfer.counterparty.name}, as it’s outside the UK. Ask ${us} about it.`}
          </AlertDescription>
        </Alert>
      )}
      {transfer.message && (
        <blockquote className="border-l-2 pl-3 text-sm whitespace-pre-wrap">
          {transfer.message}
        </blockquote>
      )}
      <ul aria-label="Files" className="divide-y rounded-md border">
        {files.map(({ id, name, kind, size, collectedAt }) => (
          <li
            key={id}
            className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm"
          >
            <DocumentIcon
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">
                {name ??
                  (status === "erased"
                    ? "File name erased"
                    : "File name hidden")}
              </span>
              <span className="text-muted-foreground">
                {fileKindLabel(kind)}
                {size !== null && ` · ${sizeText(size)}`}
                {collectedAt && (
                  <>
                    {" · "}
                    {sentBy === null ? "First downloaded" : "Collected"}{" "}
                    <Moment at={collectedAt} uk />
                  </>
                )}
              </span>
            </span>
            <FileDownload
              file={{ id, name: name ?? "this file" }}
              side="counterparty"
              offered={transfer.downloadable}
            />
          </li>
        ))}
      </ul>
      <div className="text-sm text-muted-foreground">
        {downloads.map(({ id, fileId, at, by }) => (
          <p key={id} className="break-words">
            {by} downloaded {names.get(fileId) ?? "a file"} ·{" "}
            <Moment at={at} uk />
          </p>
        ))}
        {moves.map(({ status, at }) => (
          <p key={status}>
            {transferStatuses[status]} · <Moment at={at} uk />
          </p>
        ))}
        {status === "available" && (
          <p>Available until {formatDate(transfer.expiresOn)}</p>
        )}
      </div>
      {(transfer.recallable || transfer.reportable || transfer.markable) && (
        <div>
          {transfer.recallable && (
            <RecallTransfer id={transfer.id} side="counterparty" to={us} />
          )}
          {transfer.reportable && (
            <ReportTransfer id={transfer.id} side="counterparty" from={us} />
          )}
          {transfer.markable && (
            <MarkMisdelivery
              id={transfer.id}
              side="counterparty"
              to={us}
              erased={status === "erased"}
            />
          )}
        </div>
      )}
    </article>
  );
}

function Mistake({
  transfer: {
    id,
    status,
    title,
    sentBy,
    report,
    reported,
    answerable,
    recall,
    misdelivery,
    copies,
    ownCopies,
  },
  us,
}: {
  transfer: OwnTransferRecord;
  us: string;
}) {
  const note = (text: string | null) =>
    text && <p className="break-words whitespace-pre-wrap">{text}</p>;
  return (
    <>
      {reported && report && (
        <Alert tone={answerable ? "critical" : "warning"} role="note">
          <AlertTitle>
            {answerable
              ? `Someone at ${us} says this isn’t for them`
              : "Reported as not for you"}
          </AlertTitle>
          <AlertDescription>
            {note(report.note)}
            <p>
              {answerable ? "Reported" : `${report.by} reported it`}{" "}
              <Moment at={report.at} uk />.{" "}
              {answerable
                ? "They can’t download it until you answer."
                : `Nobody on your side can download it until ${us} answers.`}
            </p>
            {answerable && (
              <div className="mt-2 text-foreground">
                <AnswerReport
                  id={id}
                  side="counterparty"
                  to={us}
                  ended={status !== "available"}
                />
              </div>
            )}
          </AlertDescription>
        </Alert>
      )}
      {!reported && report?.right && (
        <Alert role="note">
          <AlertTitle>
            {sentBy === null
              ? `${us} says this is right`
              : "Your side said this is right"}
          </AlertTitle>
          <AlertDescription>
            {note(report.right.note)}
            <p>
              Answered <Moment at={report.right.at} uk />.
            </p>
          </AlertDescription>
        </Alert>
      )}
      {sentBy === null && title === null && status !== "erased" && (
        <Alert role="note">
          <AlertTitle>The sender has taken this back</AlertTitle>
          <AlertDescription>
            You can’t download it.
            {ownCopies?.answer?.confirmed &&
              " You’ve told us you deleted your copies."}
          </AlertDescription>
        </Alert>
      )}
      {/* The notice of its recall says all this, if that was why. */}
      {misdelivery && recall?.reason !== misdelivery.reason && (
        <Alert role="note">
          <AlertTitle>This was a mistake</AlertTitle>
          <AlertDescription>
            <p>{recallReasons[misdelivery.reason]}</p>
            {note(misdelivery.note)}
            <CopiesLeft copies={copies} />
          </AlertDescription>
        </Alert>
      )}
    </>
  );
}

function CopiesLeft({ copies }: Pick<OwnTransferRecord, "copies">) {
  if (!copies) return null;
  const { people, confirmed, settled, cannotConfirm } = copies;
  return (
    <p>
      {people === 0
        ? "Nobody downloaded it."
        : [
            `${people} ${people === 1 ? "person" : "people"} downloaded it.`,
            `${confirmed} confirmed they deleted their copies.`,
            settled > 0 && `We’ve dealt with ${settled} another way.`,
            cannotConfirm > 0 && `${cannotConfirm} can’t confirm it.`,
          ]
            .filter(Boolean)
            .join(" ")}
    </p>
  );
}

import { useNudges } from "@poc/nudge/react-router";
import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { formatDate } from "@poc/ui/lib/date";
import { data, Link } from "react-router";

import { CloseFileRequest } from "../components/close-file-request";
import { EditFileRequest } from "../components/edit-file-request";
import { EraseFileRequestTitle } from "../components/erase";
import { Fact } from "../components/fact";
import { FileRequestBadges } from "../components/file-request-badges";
import {
  LegalEntityName,
  OperationsTeamName,
} from "../components/record-names";
import { CounterpartyLink, RecordLink } from "../components/record-link";
import { TransferStatusBadge } from "../components/transfer-status-badge";
import type { FileRequest as FileRequestRecord } from "../data/files.server";
import { type FileKind, kindsText } from "../lib/file-kinds";
import {
  changeSchema,
  type FileRequestAnswer,
  type FileRequestStatus,
  fileRequestStatuses,
  wantedText,
} from "../lib/file-requests";
import { askFiles } from "../lib/files-data.server";
import { jsonOf } from "../lib/json-request.server";
import { withRecipient } from "../lib/recipient-address";
import {
  counterpartyTypes,
  newTransferPath,
  transferPath,
} from "../lib/transfers";
import { ukTimeText } from "../lib/uk-time";

import type { Route } from "./+types/file-request";

/** The File request, or Not found when the User may not see it. */
export async function loader({ params, context }: Route.LoaderArgs) {
  const fileRequest = await askFiles(context, (files) =>
    files.readFileRequest(params.fileRequestId),
  );
  if (!fileRequest) throw data(null, { status: 404 });
  return { fileRequest };
}

/** Edits, completes or cancels it, for its team's members. */
export async function action({
  params: { fileRequestId: id },
  request,
  context,
}: Route.ActionArgs): Promise<FileRequestAnswer> {
  const change = await jsonOf(request, changeSchema);
  const changed = await askFiles(context, (files) =>
    "closeAs" in change
      ? files.closeFileRequest(id, change.closeAs)
      : files.editFileRequest(id, change),
  );
  return { failure: changed.ok ? undefined : changed.failure };
}

/**
 * Never the File request's own title: the Shell gives the page's to the
 * Assistant and to Trails (ADR 0117).
 */
export const meta = () => [{ title: "File request" }];

/**
 * A File request's page: what has been sent in answer and what happened on
 * the left, and the facts about it on the right.
 */
export default function FileRequest({ loaderData }: Route.ComponentProps) {
  const { fileRequest } = loaderData;
  // What answers it nudges it too.
  useNudges({ kinds: ["file-request"], id: fileRequest.id });
  const { counterparty, legalEntity, operationsTeam, status, asks } =
    fileRequest;
  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="min-w-0 text-xl font-semibold break-words">
            {fileRequest.title ?? wantedText(fileRequest.kinds)}
          </h2>
          <FileRequestBadges fileRequest={fileRequest} />
        </div>
        {asks && status === "open" && (
          <div className="flex flex-wrap gap-2">
            <CloseFileRequest as="cancelled" />
            <EditFileRequest fileRequest={fileRequest} />
            <CloseFileRequest as="completed" />
          </div>
        )}
        {fileRequest.erasable && <EraseFileRequestTitle id={fileRequest.id} />}
      </header>
      <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {fileRequest.title === null && (
            <Alert>
              <AlertTitle>This file request’s title was erased</AlertTitle>
              <AlertDescription>
                <p className="break-words whitespace-pre-wrap">
                  {fileRequest.eraseReason}
                </p>
              </AlertDescription>
            </Alert>
          )}
          <Received fileRequest={fileRequest} />
          <WhatHappened fileRequest={fileRequest} />
        </div>
        <dl className="flex flex-col gap-4 text-sm lg:border-l lg:pl-6">
          <Fact label="Asked of">
            <CounterpartyLink counterparty={counterparty} />
            <span className="block text-muted-foreground">
              {counterpartyTypes[counterparty.type]}
            </span>
            {asks && operationsTeam && (
              <Button size="sm" variant="outline" className="mt-2" asChild>
                <Link
                  to={withRecipient(newTransferPath, {
                    counterparty,
                    ...(legalEntity
                      ? { legalEntityId: legalEntity.id }
                      : { operationsTeamId: operationsTeam.id }),
                  })}
                >
                  Send them files
                </Link>
              </Button>
            )}
          </Fact>
          <Fact label="Asked">
            {ukTimeText(fileRequest.askedAt)} by {fileRequest.askedBy.name}
          </Fact>
          <Fact label="Wanted">{wantedText(fileRequest.kinds)}</Fact>
          <Fact label="Due">
            {fileRequest.dueOn ? formatDate(fileRequest.dueOn) : "No date"}
          </Fact>
          <Fact label="Legal entity">
            <LegalEntityName legalEntity={legalEntity} />
          </Fact>
          <Fact label="Operations team">
            <OperationsTeamName operationsTeam={operationsTeam} />
          </Fact>
        </dl>
      </div>
    </article>
  );
}

/** Each Transfer sent in answer, by its title or, once hidden, its kinds. */
function Received({
  fileRequest: { answers },
}: {
  fileRequest: FileRequestRecord;
}) {
  return (
    <section aria-labelledby="received" className="flex flex-col gap-2">
      <h3 id="received" className="font-medium">
        Received
      </h3>
      {answers.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet.</p>
      ) : (
        <ul className="divide-y rounded-md border text-sm">
          {answers.map((answer) => (
            <li
              key={answer.id}
              className="flex flex-wrap items-center gap-3 px-3 py-2.5"
            >
              <span className="min-w-0 flex-1 break-words">
                <RecordLink to={transferPath(answer.id)}>
                  {answer.title ?? kindsText(answer.kinds)}
                </RecordLink>
                <span className="block text-muted-foreground">
                  {[
                    answer.title !== null && kindsText(answer.kinds),
                    ukTimeText(answer.sentAt),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <TransferStatusBadge
                status={answer.status}
                collected={answer.collected}
                reported={answer.reported}
                misdelivery={answer.misdelivery}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The File request's History in words, oldest first. */
function WhatHappened({
  fileRequest: { changes },
}: {
  fileRequest: FileRequestRecord;
}) {
  return (
    <section aria-labelledby="what-happened" className="flex flex-col gap-2">
      <h3 id="what-happened" className="font-medium">
        What happened
      </h3>
      <ol className="flex flex-col gap-2 border-l pl-4 text-sm">
        {[...changes].reverse().map((change) => (
          <li key={change.id} className="flex flex-wrap gap-x-3">
            <span className="w-40 text-muted-foreground">
              {ukTimeText(change.at)}
            </span>
            <span className="min-w-0 flex-1 break-words">
              {whatChanged(change)}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** One Change in words, with what an edit made of each field. */
function whatChanged({
  kind,
  by,
  after,
}: FileRequestRecord["changes"][number]) {
  if (kind === "added") return `Asked by ${by.name}`;
  if (after.titleErased) return `Title erased by ${by.name}`;
  if (after.status) {
    return `${fileRequestStatuses[after.status as FileRequestStatus]} by ${by.name}`;
  }
  const edits = [
    "title" in after &&
      (after.title === null
        ? "a new title, since erased"
        : `title now “${after.title as string}”`),
    "kinds" in after && `now wants ${wantedText(after.kinds as FileKind[])}`,
    "dueOn" in after &&
      (after.dueOn
        ? `now due ${formatDate(after.dueOn as string)}`
        : "no longer has a due date"),
  ].filter(Boolean);
  return `Edited by ${by.name}: ${edits.join(", ")}`;
}

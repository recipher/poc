import { useNudges } from "@poc/nudge/react-router";
import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { DetailList } from "@poc/ui/components/detail-list";
import { Moment } from "@poc/ui/components/moment";
import { formatDate } from "@poc/ui/lib/date";
import { NothingYet } from "@poc/ui/patterns/empty-state";
import { RecordHeader } from "@poc/ui/patterns/record-header";
import { InboxArrowDownIcon } from "@heroicons/react/20/solid";
import { data, Link } from "react-router";

import { BackToList } from "../components/back-to";
import { CloseFileRequest } from "../components/close-file-request";
import { EraseFileRequestTitle } from "../components/erase";
import { FileRequestBadges } from "../components/file-request-badges";
import {
  LegalEntityName,
  OperationsTeamName,
} from "../components/record-names";
import { CounterpartyLink, RecordLink } from "../components/record-link";
import { FileRequestNotFound } from "../components/not-found";
import { TransferStatusBadge } from "../components/transfer-status-badge";
import type { FileRequest as FileRequestRecord } from "../data/files.server";
import { type FileKind, kindsText } from "../lib/file-kinds";
import {
  type CloseRequest,
  closeSchema,
  editFileRequestPath,
  type FileRequestAnswer,
  type FileRequestStatus,
  fileRequestStatuses,
  wantedText,
} from "../lib/file-requests";
import { askFiles } from "../lib/files-data.server";
import { closedToasts } from "../lib/files-toasts";
import { jsonOf } from "../lib/json-request.server";
import { transferNoun } from "../lib/nouns";
import { withRecipient } from "../lib/recipient-address";
import { useRecordHref } from "../lib/staff-pages";
import { postedIn, toastSave } from "../lib/toast-save";
import {
  counterpartyTypes,
  newTransferPath,
  transferPath,
} from "../lib/transfers";

import type { Route } from "./+types/file-request";

export async function loader({ params, context }: Route.LoaderArgs) {
  const fileRequest = await askFiles(context, (files) =>
    files.readFileRequest(params.fileRequestId),
  );
  if (!fileRequest) throw data(null, { status: 404 });
  return { fileRequest };
}

export async function action({
  params: { fileRequestId: id },
  request,
  context,
}: Route.ActionArgs): Promise<FileRequestAnswer> {
  const { closeAs } = await jsonOf(request, closeSchema);
  const closed = await askFiles(context, (files) =>
    files.closeFileRequest(id, closeAs),
  );
  return { failure: closed.ok ? undefined : closed.failure };
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const { closeAs } = await postedIn<CloseRequest>(request);
  return toastSave(serverAction, closedToasts[closeAs]);
}

/**
 * Never the File request's own title: the Shell gives the page's to the
 * Assistant and to Trails (ADR 0117).
 */
export const meta = () => [{ title: "File request" }];

export const ErrorBoundary = FileRequestNotFound;

export default function FileRequest({ loaderData }: Route.ComponentProps) {
  const { fileRequest } = loaderData;
  // What answers it nudges it too.
  useNudges({ kinds: ["file-request"], id: fileRequest.id });
  const href = useRecordHref();
  const { counterparty, legalEntity, operationsTeam, status, asks } =
    fileRequest;
  return (
    <article className="flex flex-col gap-6">
      <BackToList />
      <RecordHeader
        title={
          <span className="wrap-anywhere">
            {fileRequest.title ?? wantedText(fileRequest.kinds)}
          </span>
        }
        badges={<FileRequestBadges fileRequest={fileRequest} />}
        actions={
          <div className="flex gap-2">
            {asks && status === "open" && (
              <>
                <CloseFileRequest as="cancelled" />
                <Button size="sm" variant="outline" asChild>
                  <Link to={href(editFileRequestPath(fileRequest.id))}>
                    Edit
                  </Link>
                </Button>
                <CloseFileRequest as="completed" />
              </>
            )}
            {fileRequest.erasable && (
              <EraseFileRequestTitle id={fileRequest.id} />
            )}
          </div>
        }
        details={[]}
      />
      <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {fileRequest.title === null && (
            <Alert role="note">
              <AlertTitle>This File request’s title was erased</AlertTitle>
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
        <div className="lg:border-l lg:pl-6">
          <DetailList
            details={[
              {
                label: "Asked of",
                value: (
                  <>
                    <CounterpartyLink counterparty={counterparty} />
                    <span className="block text-muted-foreground">
                      {counterpartyTypes[counterparty.type]}
                    </span>
                    {asks && operationsTeam && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-2"
                        asChild
                      >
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
                  </>
                ),
              },
              {
                label: "Asked",
                value: (
                  <>
                    <Moment at={fileRequest.askedAt} uk /> by{" "}
                    {fileRequest.askedBy.name}
                  </>
                ),
              },
              { label: "Wanted", value: wantedText(fileRequest.kinds) },
              {
                label: "Due",
                value: fileRequest.dueOn
                  ? formatDate(fileRequest.dueOn)
                  : "No date",
              },
              {
                label: "Legal Entity",
                value: <LegalEntityName legalEntity={legalEntity} />,
              },
              {
                label: "Operations team",
                value: <OperationsTeamName operationsTeam={operationsTeam} />,
              },
            ]}
          />
        </div>
      </div>
    </article>
  );
}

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
        <NothingYet
          icon={InboxArrowDownIcon}
          noun={transferNoun}
          line="What they send in answer appears here."
        />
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
                  {answer.title !== null && `${kindsText(answer.kinds)} · `}
                  <Moment at={answer.sentAt} uk />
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
            <Moment at={change.at} uk className="w-52 text-muted-foreground" />
            <span className="min-w-0 flex-1 basis-60 break-words">
              {whatChanged(change)}
            </span>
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

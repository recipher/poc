import { ClockIcon, DocumentIcon } from "@heroicons/react/16/solid";
import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { formatDate } from "@poc/ui/lib/date";
import type { ReactNode } from "react";
import { data } from "react-router";

import { TransferStatusBadge } from "../components/transfer-status-badge";
import type { Transfer as TransferRecord } from "../data/files.server";
import { fileKindLabel } from "../lib/file-kinds";
import { askFiles } from "../lib/files-data.server";
import { counterpartyTypes, sizeText } from "../lib/transfers";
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
  const { counterparty, operationsTeam } = transfer;
  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-semibold">{transfer.title}</h2>
        <TransferStatusBadge status={transfer.status} />
      </header>
      <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <Notice transfer={transfer} />
          {transfer.message && (
            <blockquote className="border-l-2 pl-3 text-sm whitespace-pre-wrap">
              {transfer.message}
            </blockquote>
          )}
          <FileList transfer={transfer} />
          <WhatHappened transfer={transfer} />
        </div>
        <dl className="flex flex-col gap-4 text-sm lg:border-l lg:pl-6">
          <Fact label={transfer.direction === "out" ? "To" : "From"}>
            {counterparty.name}
            <span className="block text-muted-foreground">
              {counterpartyTypes[counterparty.type]}
            </span>
          </Fact>
          <Fact label="Sent">
            {ukTimeText(transfer.sentAt)} by {transfer.sentBy.name}
          </Fact>
          <Fact label="Legal entity">
            {transfer.legalEntity?.name ?? "None"}
          </Fact>
          <Fact label="Operations team">
            {operationsTeam?.name ?? "None yet"}
          </Fact>
          <Fact label="Expires">{formatDate(transfer.expiresOn)}</Fact>
        </dl>
      </div>
    </article>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** What the Transfer's status means for whoever is reading, if anything. */
function Notice({
  transfer: { status, direction, counterparty },
}: {
  transfer: TransferRecord;
}) {
  if (status !== "checking") return null;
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
            className="flex items-center gap-3 px-3 py-2.5 text-sm"
          >
            <DocumentIcon
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{file.name}</span>
              <span className="text-muted-foreground">
                {fileKindLabel(file.kind)} · {sizeText(file.size)}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {!transfer.opens && (
        <p className="text-sm text-muted-foreground">
          Only members of{" "}
          {transfer.operationsTeam?.name ?? "its operations team"} can read the
          message or download the files.
        </p>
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
            {change.kind === "added" ? "Sent" : "Changed"} by {change.by.name}
          </li>
        ))}
      </ol>
    </section>
  );
}

import { InboxArrowDownIcon } from "@heroicons/react/20/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { Pager } from "@poc/ui/components/pager";
import { formatDate } from "@poc/ui/lib/date";
import { NothingYet } from "@poc/ui/patterns/empty-state";
import { useId } from "react";
import { Link } from "react-router";

import type { OwnFileRequest, OwnFileRequestPage } from "../data/files.server";
import { wantedText } from "../lib/file-requests";
import { pageSize } from "../lib/list-page";
import { fileRequestNoun } from "../lib/nouns";
import { statusTone } from "../lib/status-tones";
import { answerPath, ourName, requestsParam } from "../lib/your-files";
import { ListLoading } from "./list-loading";

export function OwnFileRequests({
  shown: { fileRequests, page, pages, total },
  pageHref,
  named,
}: {
  shown: OwnFileRequestPage;
  pageHref: (page: number) => string;
  named: boolean;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-lg font-semibold">
        We need from you
      </h2>
      {fileRequests.length === 0 ? (
        <NothingYet
          icon={InboxArrowDownIcon}
          noun={fileRequestNoun}
          waiting="to answer"
        />
      ) : (
        <ListLoading label="We need from you" params={[requestsParam]}>
          {fileRequests.map((each) => (
            <Asked key={each.id} request={each} named={named} />
          ))}
          <Pager
            label="Pages of We need from you"
            page={page}
            pages={pages}
            size={pageSize}
            total={total}
            href={pageHref}
            renderLink={({ href, ...props }) => (
              <Link to={href} preventScrollReset {...props} />
            )}
          />
        </ListLoading>
      )}
    </section>
  );
}

function Asked({
  request,
  named,
}: {
  request: OwnFileRequest;
  named: boolean;
}) {
  const id = useId();
  const { title, kinds, dueOn, overdue, answer } = request;
  const answered = answer === "answered";
  return (
    <article
      aria-labelledby={id}
      className="flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4"
    >
      <div className="min-w-0 flex-1 text-sm text-muted-foreground">
        <h3
          id={id}
          className="text-base font-medium break-words text-foreground"
        >
          {title}
        </h3>
        <p>
          {wantedText(kinds)}
          {dueOn && ` · ${overdue ? "was due" : "due"} ${formatDate(dueOn)}`}
        </p>
        <p>
          {[
            `From ${ourName(request.operationsTeam)}`,
            named && `For ${request.counterparty.name}`,
            request.legalEntity && `About ${request.legalEntity}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {(overdue || answered) && (
          <p className="mt-1 flex flex-wrap gap-1">
            {overdue && (
              <Badge tone={statusTone("overdue", answered)}>Overdue</Badge>
            )}
            {answered && (
              <Badge tone={statusTone("answered", answered)}>
                You’ve sent something. We’ll check it.
              </Badge>
            )}
          </p>
        )}
        {answer === "refused" && (
          <p className="mt-1 text-critical-text">
            What you sent wasn’t accepted. Please send it again.
          </p>
        )}
      </div>
      <Button variant={answered ? "outline" : "default"} asChild>
        <Link to={answerPath(request.id)} aria-describedby={id}>
          {answered ? "Send more" : "Send these files"}
        </Link>
      </Button>
    </article>
  );
}

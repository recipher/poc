import { DocumentIcon } from "@heroicons/react/20/solid";
import { useNudges } from "@poc/nudge/react-router";
import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { Pager } from "@poc/ui/components/pager";
import { NothingYet } from "@poc/ui/patterns/empty-state";
import { RecordHeader } from "@poc/ui/patterns/record-header";
import { data, Link, useLocation } from "react-router";

import { EntriesTable } from "../components/entries-table";
import { ListLoading } from "../components/list-loading";
import { NewWith } from "../components/new-with";
import { OtherAppLink } from "../components/other-app-link";
import type { CounterpartyPage } from "../data/files.server";
import { detailOf } from "../lib/counterparties";
import { exchangedParam } from "../lib/everything";
import { newFileRequestPath } from "../lib/file-requests";
import { askFiles } from "../lib/files-data.server";
import { askedPageOf, listPageHref, pageSize } from "../lib/list-page";
import { entryNoun } from "../lib/nouns";
import { counterpartyPage } from "../lib/other-apps";
import {
  type CounterpartyType,
  counterpartyTypes,
  newTransferPath,
} from "../lib/transfers";

import type { Route } from "./+types/counterparty";

const isType = (type: string): type is CounterpartyType =>
  Object.hasOwn(counterpartyTypes, type);

export async function loader({ params, url, context }: Route.LoaderArgs) {
  const { type, counterpartyId: id } = params;
  const found = isType(type)
    ? await askFiles(context, (files) =>
        files.readCounterparty(
          { type, id },
          askedPageOf(url.searchParams, exchangedParam),
        ),
      )
    : undefined;
  if (!found) throw data(null, { status: 404 });
  return found;
}

/** Never its name: the Shell passes the page's title on (ADR 0117). */
export const meta = () => [{ title: "Counterparty" }];

export default function Counterparty({ loaderData }: Route.ComponentProps) {
  // A Nudge never says whose it is (ADR 0117).
  useNudges({ kinds: ["transfer", "file-request"] });
  const { counterparty, openers, newWith, exchanged } = loaderData;
  const { pathname, search } = useLocation();
  // A Payroll provider with nobody can be neither sent to nor asked.
  const starts = counterparty.type !== "payroll_provider" || openers.length > 0;
  return (
    <article className="flex flex-col gap-6">
      <RecordHeader
        title={
          <span className="wrap-anywhere">
            <OtherAppLink
              page={counterpartyPage(counterparty)}
              name={counterparty.name}
            />
          </span>
        }
        badges={counterparty.archived && <ArchivedBadge />}
        summary={[counterpartyTypes[counterparty.type], detailOf(counterparty)]
          .filter(Boolean)
          .join(" · ")}
        actions={
          starts && (
            <div className="flex gap-2">
              <NewWith
                label="Ask for files"
                path={newFileRequestPath}
                newWith={newWith}
                variant="outline"
              />
              <NewWith
                label="Send files"
                path={newTransferPath}
                newWith={newWith}
              />
            </div>
          )
        }
        details={[]}
      />
      <CanOpen openers={openers} />
      <section aria-labelledby="exchanged" className="flex flex-col gap-2">
        <h3 id="exchanged" className="font-medium">
          Everything exchanged
        </h3>
        {exchanged.found === 0 ? (
          <NothingYet
            icon={DocumentIcon}
            noun={entryNoun}
            line="They appear here once someone sends files or asks for them."
          />
        ) : (
          <ListLoading label="Everything exchanged" params={[exchangedParam]}>
            <EntriesTable
              label="Everything exchanged"
              entries={exchanged.entries}
              who={false}
            />
            <Pager
              page={exchanged.page}
              pages={exchanged.pages}
              size={pageSize}
              total={exchanged.found}
              href={(to) =>
                listPageHref(
                  pathname,
                  new URLSearchParams(search),
                  exchangedParam,
                  to,
                )
              }
              renderLink={({ href, ...props }) => <Link to={href} {...props} />}
            />
          </ListLoading>
        )}
      </section>
    </article>
  );
}

function CanOpen({ openers }: Pick<CounterpartyPage, "openers">) {
  return (
    <section aria-labelledby="can-open" className="flex flex-col gap-2">
      <h3 id="can-open" className="font-medium">
        Who can open files
      </h3>
      {openers.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nobody there can open files yet.
        </p>
      ) : (
        <ul className="max-w-xl divide-y rounded-md border text-sm">
          {openers.map(({ name, email, role }) => (
            <li
              key={email}
              className="flex flex-wrap justify-between gap-x-4 px-3 py-2.5"
            >
              <span className="min-w-0 break-words">
                {name ?? email}
                {name && (
                  <span className="block text-muted-foreground">{email}</span>
                )}
              </span>
              <span className="text-muted-foreground">{role}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

import { DocumentIcon } from "@heroicons/react/20/solid";
import { useNudges } from "@poc/nudge/react-router";
import { Pager } from "@poc/ui/components/pager";
import { EmptyState, NothingYet } from "@poc/ui/patterns/empty-state";
import { Link, useSearchParams } from "react-router";

import { ListLoading } from "../components/list-loading";
import { OwnCopies } from "../components/own-copies";
import { OwnFileRequests } from "../components/own-file-requests";
import { OwnTransfer } from "../components/own-transfer";
import type { OwnTransferPage } from "../data/files.server";
import { askFiles } from "../lib/files-data.server";
import { askedPageOf, listPageHref, pageSize } from "../lib/list-page";
import { transferNoun } from "../lib/nouns";
import { listParams, requestsParam, yourFilesPath } from "../lib/your-files";

import type { Route } from "./+types/your-files";

export function loader({ url, context }: Route.LoaderArgs) {
  const pageIn = (list: string) => askedPageOf(url.searchParams, list);
  return askFiles(context, async (files) => ({
    copies: await files.listOwnCopies(),
    counterparties: await files.listOwnCounterparties(),
    weNeed: await files.listOwnFileRequests(pageIn(requestsParam)),
    forYou: await files.listOwnTransfers("out", pageIn(listParams.out)),
    youSent: await files.listOwnTransfers("in", pageIn(listParams.in)),
  }));
}

export const meta = () => [{ title: "Your files" }];

export default function YourFiles({ loaderData }: Route.ComponentProps) {
  // A Nudge never says whose it is (ADR 0117).
  useNudges({ kinds: ["transfer", "file-request"] });
  const [search] = useSearchParams();
  const { copies, counterparties, weNeed, forYou, youSent } = loaderData;
  if (counterparties.length === 0) {
    return (
      <EmptyState icon={DocumentIcon}>
        You don’t exchange files with our Operations teams
      </EmptyState>
    );
  }
  const named = counterparties.length > 1;
  return (
    <div className="flex max-w-3xl flex-col gap-10">
      <OwnCopies copies={copies} named={named} />
      <OwnFileRequests
        shown={weNeed}
        pageHref={(to) =>
          listPageHref(yourFilesPath, search, requestsParam, to)
        }
        named={named}
      />
      <TransferList
        heading="For you"
        param={listParams.out}
        shown={forYou}
        named={named}
      />
      <TransferList
        heading="You sent"
        param={listParams.in}
        shown={youSent}
        named={named}
      />
    </div>
  );
}

function TransferList({
  heading,
  param,
  shown: { transfers, page, pages, total },
  named,
}: {
  heading: string;
  param: string;
  shown: OwnTransferPage;
  named: boolean;
}) {
  const [search] = useSearchParams();
  return (
    <section aria-labelledby={param} className="flex flex-col gap-3">
      <h2 id={param} className="text-lg font-semibold">
        {heading}
      </h2>
      {transfers.length === 0 ? (
        <NothingYet icon={DocumentIcon} noun={transferNoun} />
      ) : (
        <ListLoading label={heading} params={[param]}>
          {transfers.map((transfer) => (
            <OwnTransfer key={transfer.id} transfer={transfer} named={named} />
          ))}
          <Pager
            label={`Pages of ${heading}`}
            page={page}
            pages={pages}
            size={pageSize}
            total={total}
            href={(to) => listPageHref(yourFilesPath, search, param, to)}
            renderLink={({ href, ...props }) => (
              <Link to={href} preventScrollReset {...props} />
            )}
          />
        </ListLoading>
      )}
    </section>
  );
}

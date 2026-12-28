import { Pager } from "@poc/ui/components/pager";
import { Link, useSearchParams } from "react-router";

import { OwnTransfer } from "../components/own-transfer";
import type { OwnTransferPage } from "../data/files.server";
import { askFiles } from "../lib/files-data.server";
import { askedPageOf } from "../lib/list-page";
import { listParams, yourFilesPath } from "../lib/your-files";

import type { Route } from "./+types/your-files";

/** What the User's Counterparties were sent, and what they sent us. */
export function loader({ url, context }: Route.LoaderArgs) {
  const pageIn = (list: string) => askedPageOf(url.searchParams, list);
  return askFiles(context, async (files) => ({
    counterparties: await files.listOwnCounterparties(),
    forYou: await files.listOwnTransfers("out", pageIn(listParams.out)),
    youSent: await files.listOwnTransfers("in", pageIn(listParams.in)),
  }));
}

export const meta = () => [{ title: "Your files" }];

/**
 * The one page a Counterparty's people have: what's for them, then what they
 * sent.
 */
export default function YourFiles({ loaderData }: Route.ComponentProps) {
  const { counterparties, forYou, youSent } = loaderData;
  if (counterparties.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        You don’t exchange files with our operations teams.
      </p>
    );
  }
  const named = counterparties.length > 1;
  return (
    <div className="flex max-w-3xl flex-col gap-10">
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

/** One of the page's two lists, paged on its own. */
function TransferList({
  heading,
  param,
  shown: { transfers, page, pages },
  named,
}: {
  heading: string;
  param: string;
  shown: OwnTransferPage;
  named: boolean;
}) {
  const [search] = useSearchParams();
  const pageHref = (to: number) => {
    const next = new URLSearchParams(search);
    next.set(param, String(to));
    return `${yourFilesPath}?${next}`;
  };
  return (
    <section aria-labelledby={param} className="flex flex-col gap-3">
      <h2 id={param} className="text-lg font-semibold">
        {heading}
      </h2>
      {transfers.length === 0 && (
        <p className="text-sm text-muted-foreground">Nothing yet.</p>
      )}
      {transfers.map((transfer) => (
        <OwnTransfer key={transfer.id} transfer={transfer} named={named} />
      ))}
      {pages > 1 && (
        <Pager
          label={`Pages of ${heading}`}
          page={page}
          pages={pages}
          href={pageHref}
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
      )}
    </section>
  );
}

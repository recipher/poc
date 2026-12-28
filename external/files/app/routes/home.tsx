import { DocumentIcon } from "@heroicons/react/20/solid";
import { EmptyState } from "@poc/ui/components/empty-state";
import { Pager } from "@poc/ui/components/pager";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { Link } from "react-router";

import { TransferStatusBadge } from "../components/transfer-status-badge";
import { askFiles } from "../lib/files-data.server";
import { askedPageOf, pageHref } from "../lib/list-page";
import { counterpartyTypes } from "../lib/transfers";
import { ukTimeText } from "../lib/uk-time";

import type { Route } from "./+types/home";

/** The page `?page=` asks for of the Transfers the User may see. */
export function loader({ url, context }: Route.LoaderArgs) {
  return askFiles(context, (files) =>
    files.listTransfers(askedPageOf(url.searchParams)),
  );
}

export const meta = () => [{ title: "Files" }];

/** Files' landing page: the Transfers the User may see, newest first. */
export default function Home({ loaderData }: Route.ComponentProps) {
  const { transfers, page, pages } = loaderData;
  if (transfers.length === 0) {
    return <EmptyState icon={DocumentIcon}>No transfers yet.</EmptyState>;
  }
  return (
    <div className="flex flex-col gap-4">
      <Table aria-label="Transfers">
        <TableHeader>
          <TableRow>
            <TableHead>Title</TableHead>
            <TableHead>Who</TableHead>
            <TableHead>Legal entity</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Sent</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {transfers.map((transfer) => (
            <TableRow key={transfer.id}>
              <TableCell>
                <Link
                  to={`/transfers/${transfer.id}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {transfer.title}
                </Link>
              </TableCell>
              <TableCell>
                {transfer.direction === "out" ? "To" : "From"}{" "}
                {transfer.counterparty.name}
                <span className="block text-muted-foreground">
                  {counterpartyTypes[transfer.counterparty.type]}
                </span>
              </TableCell>
              <TableCell>{transfer.legalEntity?.name ?? "None"}</TableCell>
              <TableCell>
                <TransferStatusBadge
                  status={transfer.status}
                  collected={transfer.collected}
                />
              </TableCell>
              <TableCell>{ukTimeText(transfer.sentAt)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pager
        page={page}
        pages={pages}
        href={(to) => pageHref("/", to)}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
    </div>
  );
}

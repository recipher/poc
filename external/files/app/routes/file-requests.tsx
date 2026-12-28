import { InboxArrowDownIcon } from "@heroicons/react/20/solid";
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
import { formatDate } from "@poc/ui/lib/date";
import { Link } from "react-router";

import { FileRequestBadges } from "../components/file-request-badges";
import {
  fileRequestPath,
  fileRequestsPath,
  wantedText,
} from "../lib/file-requests";
import { askFiles } from "../lib/files-data.server";
import { askedPageOf, pageHref } from "../lib/list-page";
import { counterpartyTypes } from "../lib/transfers";

import type { Route } from "./+types/file-requests";

/** The page `?page=` asks for of the File requests our staff may see. */
export function loader({ url, context }: Route.LoaderArgs) {
  return askFiles(context, (files) =>
    files.listFileRequests(askedPageOf(url.searchParams)),
  );
}

export const meta = () => [{ title: "File requests" }];

/** What our Operations teams have asked for, the Open ones first. */
export default function FileRequests({ loaderData }: Route.ComponentProps) {
  const { fileRequests, page, pages } = loaderData;
  if (fileRequests.length === 0) {
    return (
      <EmptyState icon={InboxArrowDownIcon}>No file requests yet.</EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <Table aria-label="File requests">
        <TableHeader>
          <TableRow>
            <TableHead>Title</TableHead>
            <TableHead>Who from</TableHead>
            <TableHead>Legal entity</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Due</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {fileRequests.map((each) => (
            <TableRow key={each.id}>
              <TableCell>
                <Link
                  to={fileRequestPath(each.id)}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {each.title ?? "Title erased"}
                </Link>
                <span className="block text-muted-foreground">
                  {wantedText(each.kinds)}
                </span>
              </TableCell>
              <TableCell>
                {each.counterparty.name}
                <span className="block text-muted-foreground">
                  {counterpartyTypes[each.counterparty.type]}
                </span>
              </TableCell>
              <TableCell>{each.legalEntity?.name ?? "None"}</TableCell>
              <TableCell>
                <FileRequestBadges fileRequest={each} />
              </TableCell>
              <TableCell>
                {each.dueOn ? formatDate(each.dueOn) : "No date"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pager
        page={page}
        pages={pages}
        href={(to) => pageHref(fileRequestsPath, to)}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
    </div>
  );
}

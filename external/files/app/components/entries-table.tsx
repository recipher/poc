import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import type { ReactNode } from "react";

import type { Entry } from "../data/files.server";
import {
  columnNames,
  entryTypes,
  type FilteredColumn,
} from "../lib/everything";
import { counterpartyTypes } from "../lib/transfers";
import { ukTimeText } from "../lib/uk-time";
import { CounterpartyLink, EntryLink } from "./record-link";
import { StatusBadges } from "./status-badge";

/**
 * Transfers and File requests as one table, each opening its page, with who
 * it's with unless `who` says that they all are with one Counterparty.
 */
export function EntriesTable({
  label,
  entries,
  who = true,
  head = (column) => columnNames[column],
}: {
  label: string;
  entries: readonly Entry[];
  who?: boolean;
  /** What heads a column, in place of its name. */
  head?: (column: FilteredColumn) => ReactNode;
}) {
  return (
    <Table aria-label={label}>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>{head("types")}</TableHead>
          <TableHead>Title</TableHead>
          {who && <TableHead>{head("who")}</TableHead>}
          <TableHead>{head("legalEntities")}</TableHead>
          <TableHead>{head("statuses")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.map((entry) => (
          <TableRow key={entry.id}>
            <TableCell>{ukTimeText(entry.at)}</TableCell>
            <TableCell className="text-muted-foreground">
              {entryTypes[entry.type]}
            </TableCell>
            <TableCell className="break-words whitespace-normal">
              <EntryLink entry={entry} />
            </TableCell>
            {who && (
              <TableCell>
                <CounterpartyLink counterparty={entry.counterparty} />
                <span className="block text-muted-foreground">
                  {counterpartyTypes[entry.counterparty.type]}
                </span>
              </TableCell>
            )}
            <TableCell>{entry.legalEntity?.name ?? "None"}</TableCell>
            <TableCell>
              <StatusBadges shown={entry.shown} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

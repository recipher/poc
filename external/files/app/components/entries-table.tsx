import { Moment } from "@poc/ui/components/moment";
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
import { CounterpartyLink, EntryLink } from "./record-link";
import { StatusBadges } from "./status-badge";

export function EntriesTable({
  label,
  entries,
  who = true,
  head = (column) => columnNames[column],
}: {
  label: string;
  entries: readonly Entry[];
  who?: boolean;
  head?: (column: FilteredColumn) => ReactNode;
}) {
  return (
    <Table aria-label={label}>
      <TableHeader>
        <TableRow>
          <TableHead>Date (UK time)</TableHead>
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
            <TableCell>
              <Moment at={entry.at} uk="unlabelled" />
            </TableCell>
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

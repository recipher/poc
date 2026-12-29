import type { ReactNode } from "react";
import { Link } from "react-router";

import type { Entry } from "../data/files.server";
import { counterpartyPath, entryName, entryPath } from "../lib/everything";
import { useRecordHref } from "../lib/staff-pages";
import type { CounterpartyRef } from "../lib/transfers";

export function RecordLink({
  to,
  children,
}: {
  to: string;
  children: ReactNode;
}) {
  const href = useRecordHref();
  return (
    <Link
      to={href(to)}
      className="font-medium underline-offset-4 hover:underline"
    >
      {children}
    </Link>
  );
}

export const CounterpartyLink = ({
  counterparty,
}: {
  counterparty: CounterpartyRef & { name: string };
}) => (
  <RecordLink to={counterpartyPath(counterparty)}>
    {counterparty.name}
  </RecordLink>
);

export const EntryLink = ({ entry }: { entry: Entry }) => (
  <RecordLink to={entryPath(entry)}>{entryName(entry)}</RecordLink>
);

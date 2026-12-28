import { Badge } from "@poc/ui/components/badge";

import { transferStatuses, type TransferStatus } from "../lib/transfers";

const variants = {
  checking: "outline",
  available: "default",
  refused: "destructive",
  recalled: "secondary",
  expired: "secondary",
  erased: "secondary",
} as const satisfies Record<TransferStatus, string>;

/** A Transfer's status, as a badge. */
export function TransferStatusBadge({ status }: { status: TransferStatus }) {
  return <Badge variant={variants[status]}>{transferStatuses[status]}</Badge>;
}

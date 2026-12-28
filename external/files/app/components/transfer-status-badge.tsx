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

/**
 * A Transfer's status, as a badge: an Available one that has been Collected
 * says that instead.
 */
export function TransferStatusBadge({
  status,
  collected,
}: {
  status: TransferStatus;
  collected: boolean;
}) {
  if (status === "available" && collected) {
    return <Badge variant="secondary">Collected</Badge>;
  }
  return <Badge variant={variants[status]}>{transferStatuses[status]}</Badge>;
}

import type { TransferStatus } from "../lib/transfers";
import { StatusBadge } from "./status-badge";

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
  return (
    <StatusBadge
      shown={status === "available" && collected ? "collected" : status}
    />
  );
}

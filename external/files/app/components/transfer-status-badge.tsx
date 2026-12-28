import type { TransferStatus } from "../lib/transfers";
import { StatusBadges } from "./status-badge";

/**
 * A Transfer's status, as a badge: an Available one that's Reported, or has
 * been Collected, says that instead. A Misdelivery says so beside it, to
 * those who may know.
 */
export function TransferStatusBadge({
  status,
  collected,
  reported,
  misdelivery,
}: {
  status: TransferStatus;
  collected: boolean;
  reported: boolean;
  misdelivery: boolean;
}) {
  return (
    <StatusBadges
      shown={[
        ...(status !== "available"
          ? [status]
          : reported
            ? []
            : ([collected ? "collected" : status] as const)),
        ...(reported ? (["reported"] as const) : []),
        ...(misdelivery ? (["misdelivery"] as const) : []),
      ]}
    />
  );
}

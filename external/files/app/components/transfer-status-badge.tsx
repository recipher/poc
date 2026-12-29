import type { TransferStatus } from "../lib/transfers";
import { StatusBadges } from "./status-badge";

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

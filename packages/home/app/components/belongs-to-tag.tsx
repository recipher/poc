import { Badge } from "@poc/ui/components/badge";

import type { BelongsTo } from "../data/visible.server";

/**
 * Whom a Legal Entity, or its Pay run, belongs to. Its Account goes unsaid
 * on a page `scoped` to that one.
 */
export function BelongsToTag({
  belongsTo,
  scoped = false,
}: {
  belongsTo: BelongsTo;
  scoped?: boolean;
}) {
  switch (belongsTo.kind) {
    case "account":
      return scoped ? null : <Badge variant="outline">{belongsTo.name}</Badge>;
    case "internal":
      return <Badge variant="secondary">Internal</Badge>;
    case "employerOfRecord":
      return <Badge variant="secondary">Employer of record</Badge>;
  }
}

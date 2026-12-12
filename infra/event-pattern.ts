// A subscriber's EventBridge event pattern, built here rather than by SST,
// whose `pattern` can only AND a list of sources with a list of
// detail-types: narrowing one source alone, as the Inbox's rule narrows
// Holidays' to `Sync finished` (ADR 0055), takes an `$or`.

/** An EventBridge event pattern, as a rule's `eventPattern` holds it as JSON. */
export type EventPattern =
  | { "detail-type"?: string[]; source: string[] }
  | { $or: { "detail-type"?: string[]; source: string[] }[] };

/**
 * The pattern for Events whose `source` is one of `sources` and, given
 * `detailTypes`, whose `detail-type` is one of those; except that a source
 * in `detailTypesOf` gives only its own `detail-type`s there.
 */
export function eventPattern({
  sources,
  detailTypes,
  detailTypesOf = {},
}: {
  sources: string[];
  detailTypes?: string[];
  detailTypesOf?: Record<string, string[]>;
}): EventPattern {
  const narrowed = Object.keys(detailTypesOf);
  const stray = narrowed.filter((source) => !sources.includes(source));
  if (stray.length > 0) {
    throw new Error(
      `Can't narrow ${stray.join(", ")}: the subscriber doesn't take it.`,
    );
  }
  const branch = (types: string[] | undefined, from: string[]) => ({
    ...(types ? { "detail-type": types } : {}),
    source: from,
  });
  const rest = sources.filter((source) => !narrowed.includes(source));
  if (narrowed.length === 0) return branch(detailTypes, sources);
  return {
    $or: [
      ...(rest.length > 0 ? [branch(detailTypes, rest)] : []),
      ...narrowed.map((source) => branch(detailTypesOf[source], [source])),
    ],
  };
}

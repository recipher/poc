/**
 * What `infra/assistant.ts` needs from the Assistant, free of dependencies
 * so SST's config can import it.
 */

/**
 * The Assistant's one table (ADR 0040), in the shape `sst.aws.Dynamo`
 * takes, so infra and the local table are made from the same definition.
 *
 * - A Conversation is `pk = USER#<sub>`, `sk = CONV#<id>`.
 * - A message is `pk = CONV#<id>`, `sk = MSG#<ulid>`.
 * - `byUpdated` lists a User's Conversations newest first: only Conversation
 *   items have `updated`, so it holds nothing else.
 * - `expiresAt` (epoch seconds) is the TTL, for the items that expire.
 */
export const assistantTable = {
  fields: { pk: "string", sk: "string", updated: "string" },
  primaryIndex: { hashKey: "pk", rangeKey: "sk" },
  globalIndexes: { byUpdated: { hashKey: "pk", rangeKey: "updated" } },
  ttl: "expiresAt",
} as const;

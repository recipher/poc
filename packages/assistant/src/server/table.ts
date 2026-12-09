import {
  CreateTableCommand,
  type DynamoDBClient,
  ResourceInUseException,
  UpdateTimeToLiveCommand,
} from "@aws-sdk/client-dynamodb";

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

/**
 * Makes the table in DynamoDB Local, as infra would on AWS, unless it's
 * there already. Only ever for a local endpoint: tests, e2e and `sst dev`.
 */
export async function createLocalTable(
  client: DynamoDBClient,
  tableName: string,
): Promise<void> {
  const { fields, primaryIndex, globalIndexes, ttl } = assistantTable;
  try {
    await client.send(
      new CreateTableCommand({
        TableName: tableName,
        BillingMode: "PAY_PER_REQUEST",
        AttributeDefinitions: Object.keys(fields).map((name) => ({
          AttributeName: name,
          AttributeType: "S",
        })),
        KeySchema: [
          { AttributeName: primaryIndex.hashKey, KeyType: "HASH" },
          { AttributeName: primaryIndex.rangeKey, KeyType: "RANGE" },
        ],
        GlobalSecondaryIndexes: Object.entries(globalIndexes).map(
          ([name, index]) => ({
            IndexName: name,
            KeySchema: [
              { AttributeName: index.hashKey, KeyType: "HASH" },
              { AttributeName: index.rangeKey, KeyType: "RANGE" },
            ],
            Projection: { ProjectionType: "ALL" },
          }),
        ),
      }),
    );
  } catch (error) {
    if (error instanceof ResourceInUseException) return;
    throw error;
  }
  await client.send(
    new UpdateTimeToLiveCommand({
      TableName: tableName,
      TimeToLiveSpecification: { AttributeName: ttl, Enabled: true },
    }),
  );
}

import {
  CreateTableCommand,
  type DynamoDBClient,
  ResourceInUseException,
  UpdateTimeToLiveCommand,
} from "@aws-sdk/client-dynamodb";

import { assistantTable } from "../infra.ts";

export { assistantTable };

/**
 * Makes the table in DynamoDB Local, as infra would on AWS, unless it's
 * there already. Only ever for a local endpoint: tests and e2e.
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

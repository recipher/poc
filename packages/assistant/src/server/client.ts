import { DynamoDBClient } from "@aws-sdk/client-dynamodb";

/**
 * A DynamoDB client for the Assistant's table. Given `endpoint`, it talks to
 * DynamoDB Local there, with dummy credentials (DynamoDB Local's shared
 * database ignores them); without, to DynamoDB in the environment's Region
 * with its credentials.
 *
 * The endpoint is the Assistant's own, never `AWS_ENDPOINT_URL_DYNAMODB`,
 * which e2e points at its stub for the sign-out record.
 */
export function dynamoClient(endpoint?: string): DynamoDBClient {
  if (!endpoint) return new DynamoDBClient({ maxAttempts: 2 });
  return new DynamoDBClient({
    endpoint,
    region: "eu-west-2",
    credentials: { accessKeyId: "local", secretAccessKey: "local" },
    maxAttempts: 2,
  });
}

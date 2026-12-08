// The stub's DynamoDB: the sign-out record (ADR 0005) and the Impersonation
// record (ADR 0015), each a table of items by `sid`, in memory for the run,
// ignoring the TTL. The packages reach it at `AWS_ENDPOINT_URL_DYNAMODB`,
// through `@poc/auth`'s own DynamoDB adapters.

export interface DynamoResponse {
  status: number;
  body: unknown;
}

/** Each table's items, by table name, then by `sid`. */
export type Tables = Map<string, Map<string, unknown>>;

/** A new, empty set of tables. */
export function tables(): Tables {
  return new Map();
}

function table(all: Tables, name: unknown) {
  const key = String(name);
  let items = all.get(key);
  if (!items) {
    items = new Map();
    all.set(key, items);
  }
  return items;
}

/**
 * Answers DynamoDB's `GetItem`, `PutItem` and `DeleteItem`, as JSON over
 * HTTP, by `X-Amz-Target`, or returns undefined for a request that isn't
 * DynamoDB's.
 */
export function dynamo(
  all: Tables,
  target: string,
  body: string,
): DynamoResponse | undefined {
  if (!target.startsWith("DynamoDB_")) return undefined;
  const request = JSON.parse(body || "{}");
  const items = table(all, request.TableName);
  switch (target) {
    case "DynamoDB_20120810.GetItem": {
      const item = items.get(request.Key?.sid?.S);
      return { status: 200, body: item ? { Item: item } : {} };
    }
    case "DynamoDB_20120810.PutItem":
      items.set(request.Item?.sid?.S, request.Item);
      return { status: 200, body: {} };
    case "DynamoDB_20120810.DeleteItem":
      items.delete(request.Key?.sid?.S);
      return { status: 200, body: {} };
  }
  return {
    status: 400,
    body: {
      __type: "com.amazonaws.dynamodb.v20120810#UnknownOperationException",
      message: `The stub doesn't answer ${target}`,
    },
  };
}

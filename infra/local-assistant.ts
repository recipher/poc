// The Shell's Assistant environment off AWS: under `sst dev` and in e2e.
// Free of SST's globals, so e2e's stand-in environment can import it.

import { DYNAMODB_ENDPOINT } from "@poc/db/local/constants";

/**
 * The Shell's environment for an Assistant on DynamoDB Local and the fake
 * model (`packages/shell/app/lib/assistant.server.ts` reads it): `table`
 * in the local container, made there on first use. `fakeDelayMs` is how
 * long the fake waits before each delta.
 */
export function localAssistantEnvironment(
  table: string,
  { fakeDelayMs = 30 }: { fakeDelayMs?: number } = {},
): Record<string, string> {
  return {
    ASSISTANT_TABLE: table,
    ASSISTANT_DYNAMODB_ENDPOINT: DYNAMODB_ENDPOINT,
    ASSISTANT_MODEL: "fake",
    ASSISTANT_FAKE_DELAY_MS: String(fakeDelayMs),
  };
}

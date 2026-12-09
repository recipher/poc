// The Shell's Assistant environment off AWS, in e2e.
// Free of SST's globals, so e2e's stand-in environment can import it.

import {
  assistantDefaults,
  type AssistantEnvironment,
} from "@poc/assistant/infra";
import { DYNAMODB_ENDPOINT } from "@poc/db/local/constants";

/**
 * The Shell's environment for an Assistant on DynamoDB Local and the fake
 * model (`AssistantEnvironment`, in `@poc/assistant/infra`, says what each
 * variable holds): `table` in the local container, made there on first
 * use. `fakeDelayMs` is how long the fake waits before each delta.
 */
export function localAssistantEnvironment(
  table: string,
  {
    fakeDelayMs = assistantDefaults.fakeDelayMs,
  }: { fakeDelayMs?: number } = {},
): Record<string, string> {
  return {
    ASSISTANT_TABLE: table,
    ASSISTANT_DYNAMODB_ENDPOINT: DYNAMODB_ENDPOINT,
    ASSISTANT_MODEL: "fake",
    ASSISTANT_FAKE_DELAY_MS: String(fakeDelayMs),
  } satisfies Partial<AssistantEnvironment>;
}

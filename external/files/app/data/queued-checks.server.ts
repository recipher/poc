// The delayed checks on a deployed stage: messages on the queue of scan
// results, which hold off until they're due (ADR 0112).
import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";

import { checkMessage, type Checks } from "./checks.server.ts";

/** The longest SQS holds a message, in seconds: 15 minutes. */
const longestDelay = 900;

/** Checks asked for through the queue at `queueUrl`. */
export function queuedChecks(queueUrl: string): Checks {
  const client = new SQSClient({});
  return {
    async schedule(transferId, delay) {
      await client.send(
        new SendMessageCommand({
          QueueUrl: queueUrl,
          MessageBody: JSON.stringify(checkMessage(transferId)),
          DelaySeconds: Math.min(Math.ceil(delay / 1000), longestDelay),
        }),
      );
    },
  };
}

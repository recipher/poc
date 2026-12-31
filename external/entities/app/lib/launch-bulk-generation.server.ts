import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { isolated } from "@poc/frame/isolation.server";
import { Resource } from "sst";

import { runBulkGeneration } from "../data/bulk-generation-run.server.ts";
import type { LaunchBulkGeneration } from "../data/bulk-generations.server.ts";
import { entitiesDb } from "./db.server.ts";
import { publisher } from "./publisher.server.ts";

let lambda: LambdaClient | undefined;

/**
 * Launches a started Bulk generation without waiting for it to run: in
 * Isolation (`POC_ISOLATED`) in the server process, otherwise in its Lambda,
 * `EntitiesBulkGeneration`, invoked asynchronously. Throws when the Lambda
 * can't be invoked.
 */
export const launchBulkGeneration: LaunchBulkGeneration = async (launched) => {
  if (isolated()) {
    void runBulkGeneration(entitiesDb(), launched, { publisher }).catch(
      (error: unknown) =>
        console.error(`Bulk generation ${launched.id} failed`, error),
    );
    return;
  }
  lambda ??= new LambdaClient();
  await lambda.send(
    new InvokeCommand({
      FunctionName: Resource.EntitiesBulkGeneration.name,
      InvocationType: "Event",
      Payload: JSON.stringify(launched),
    }),
  );
};

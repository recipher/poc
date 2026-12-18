import {
  BedrockClient,
  type InferenceProfileSummary,
  ListInferenceProfilesCommand,
} from "@aws-sdk/client-bedrock";

import { assistantProfiles } from "../infra.ts";
import { bedrockModel } from "../server/bedrock-model.ts";
import type { Model } from "../server/model.ts";
import type { ModelName } from "./cli.ts";

/** Where the profiles are made. */
const region = "eu-west-2";

/** Every application inference profile in the account. */
async function applicationProfiles(
  client: BedrockClient,
): Promise<InferenceProfileSummary[]> {
  const profiles: InferenceProfileSummary[] = [];
  let nextToken: string | undefined;
  do {
    const page = await client.send(
      new ListInferenceProfilesCommand({
        typeEquals: "APPLICATION",
        ...(nextToken && { nextToken }),
      }),
    );
    profiles.push(...(page.inferenceProfileSummaries ?? []));
    nextToken = page.nextToken;
  } while (nextToken);
  return profiles;
}

/**
 * The real models, on Bedrock, with the developer's own credentials: each
 * through the account's application inference profile of its name
 * (`assistantProfiles`), found as a deploy finds a stage's, and with the
 * profile's foundation model as its id. Throws for a profile the account
 * doesn't have.
 */
export function bedrockModels(
  client = new BedrockClient({ region }),
): (name: ModelName) => Promise<Model> {
  let listed: Promise<InferenceProfileSummary[]> | undefined;
  return async (name) => {
    listed ??= applicationProfiles(client);
    const profileName = assistantProfiles[name];
    const found = (await listed).find(
      (profile) => profile.inferenceProfileName === profileName,
    );
    const modelId = found?.models?.[0]?.modelArn?.split("/").at(-1);
    if (!found?.inferenceProfileArn || !modelId) {
      throw new Error(
        `No application inference profile ${profileName} in this account: packages/assistant/README.md, “Made by hand”, says how to make it.`,
      );
    }
    return bedrockModel({ profileArn: found.inferenceProfileArn, modelId });
  };
}

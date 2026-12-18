import type { BedrockClient } from "@aws-sdk/client-bedrock";
import { expect, it } from "vitest";

import { bedrockModels } from "./bedrock.ts";

/** A stand-in for Bedrock's control plane, listing `pages` of profiles. */
function listing(pages: { name: string; id: string; model?: string }[][]) {
  const sent: unknown[] = [];
  const client = {
    async send(command: { input: { nextToken?: string } }) {
      sent.push(command.input);
      const page = Number(command.input.nextToken ?? 0);
      return {
        inferenceProfileSummaries: pages[page].map(({ name, id, model }) => ({
          inferenceProfileName: name,
          inferenceProfileArn: `arn:aws:bedrock:eu-west-2:1:application-inference-profile/${id}`,
          models: model
            ? [
                {
                  modelArn: `arn:aws:bedrock:eu-west-2::foundation-model/${model}`,
                },
              ]
            : [],
        })),
        ...(page + 1 < pages.length && { nextToken: String(page + 1) }),
      };
    },
  } as unknown as BedrockClient;
  return { client, sent };
}

it("finds each model's application inference profile by name, on whichever page, and ids the model by the profile's foundation model", async () => {
  const { client, sent } = listing([
    [{ name: "another", id: "x", model: "anthropic.claude-opus" }],
    [
      {
        name: "poc-assistant-sonnet",
        id: "s",
        model: "anthropic.claude-sonnet-5-5",
      },
    ],
  ]);
  const modelFor = bedrockModels(client);
  expect((await modelFor("sonnet")).id).toBe("anthropic.claude-sonnet-5-5");
  expect(sent).toEqual([
    { typeEquals: "APPLICATION" },
    { typeEquals: "APPLICATION", nextToken: "1" },
  ]);
});

it("says what to make when the account has no such profile", async () => {
  const { client } = listing([[{ name: "poc-assistant-sonnet", id: "s" }]]);
  const modelFor = bedrockModels(client);
  await expect(modelFor("haiku")).rejects.toThrow(
    "No application inference profile poc-assistant-haiku in this account: packages/assistant/README.md, “Made by hand”, says how to make it.",
  );
  await expect(modelFor("sonnet")).rejects.toThrow(
    "No application inference profile poc-assistant-sonnet",
  );
});

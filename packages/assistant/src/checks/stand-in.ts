import {
  invalidInput,
  listedTool,
  type Proposed,
  type Refusal,
} from "@poc/tools";
import type { AppTools, ToolOutcome } from "@poc/tools/client";
import { z } from "zod";

import { offeredName } from "../server/tools.ts";
import type { Committed } from "./apps.ts";
import type { Answer } from "./case.ts";

/**
 * The App and Tool a name the model is offered belongs to, among the
 * committed ones: none for a name nobody committed.
 */
export function toolOf(
  committed: Committed,
  offered: string,
): { app: string; tool: string } | undefined {
  for (const [app, { examples }] of Object.entries(committed)) {
    const tool = Object.keys(examples).find(
      (name) => offeredName(app, name) === offered,
    );
    if (tool) return { app, tool };
  }
  return undefined;
}

/**
 * The Apps as the live checks serve them to the reply loop, in place of
 * HTTP: each lists its committed Tools, and answers a call as the case
 * says (`answers`, by the name the Tool is offered under), or with the
 * Tool's first committed example; a Tool asked to propose answers a
 * Proposal, unless the case writes its answer out. Input that doesn't fit the Tool's
 * committed schema is refused first, as its App would refuse it.
 */
export function standInApps(
  committed: Committed,
  answers: Record<string, Answer> = {},
): AppTools {
  return {
    async list(app) {
      const found = committed[app];
      return found
        ? { kind: "listed", tools: found.tools }
        : { kind: "unavailable", why: "network" };
    },
    async run(app, { name, input, step }): Promise<ToolOutcome> {
      const examples = committed[app]?.examples[name];
      if (!examples) return { kind: "no_such_tool" };
      const refusal = misfit(committed[app].tools, name, input);
      if (refusal) return { kind: "refusal", refusal };
      const answer = answers[offeredName(app, name)];
      if (typeof answer === "function") return answer(input);
      if (typeof answer === "object") return answer;
      // Its examples are what it answers once done, which no reply sees.
      if (step === "propose")
        return { kind: "proposal", proposal: standInProposal };
      return {
        kind: "result",
        result:
          answer === undefined ? Object.values(examples)[0] : examples[answer],
      };
    },
  };
}

/**
 * What a Tool that acts proposes here, whatever its input: the model is
 * told only that a card waits, never what the card says.
 */
export const standInProposal: Proposed = {
  action: "Proposed in the live checks",
  summary: "What the App would say it would do.",
  fingerprint: "live-checks",
};

/**
 * The refusal an App gives input that doesn't fit the Tool `name`'s listed
 * schema: none for input that fits, or a Tool listed without one. The
 * listed schema leaves out what JSON Schema can't say (a Country's code
 * being a real one), so the App may still refuse what passes here.
 */
function misfit(
  listed: unknown[],
  name: string,
  input: unknown,
): Refusal | undefined {
  const tool = listed
    .map((each) => listedTool.safeParse(each))
    .find((each) => each.success && each.data.name === name);
  if (!tool?.success) return undefined;
  const parsed = z.fromJSONSchema(tool.data.input).safeParse(input ?? {});
  return parsed.success ? undefined : invalidInput(parsed.error);
}

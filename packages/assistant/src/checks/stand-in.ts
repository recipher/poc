import type { AppTools, ToolOutcome } from "@poc/tools/client";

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
 * Tool's first committed example.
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
    async run(app, { name, input }): Promise<ToolOutcome> {
      const examples = committed[app]?.examples[name];
      if (!examples) return { kind: "no-such-tool" };
      const answer = answers[offeredName(app, name)];
      if (answer === undefined) {
        return { kind: "result", result: Object.values(examples)[0] };
      }
      if (typeof answer === "string") {
        return { kind: "result", result: examples[answer] };
      }
      return typeof answer === "function" ? answer(input) : answer;
    },
  };
}

import { readCommitted } from "./apps.ts";
import { bedrockModels } from "./bedrock.ts";
import { cases } from "./cases.ts";
import { liveChecks } from "./cli.ts";

/**
 * The live checks on what's real: the committed cases, each App's
 * committed Tools read from under `repositoryRoot`, and the models on
 * Bedrock. Returns the exit code.
 */
export function live(
  argv: string[],
  { repositoryRoot, directory }: { repositoryRoot: string; directory: string },
): Promise<number> {
  return liveChecks(argv, {
    modelFor: bedrockModels(),
    committed: readCommitted(repositoryRoot),
    cases,
    directory,
  });
}

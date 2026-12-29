import { readCommitted } from "./apps.ts";
import { bedrockModels } from "./bedrock.ts";
import { cases } from "./cases.ts";
import { liveChecks } from "./cli.ts";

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

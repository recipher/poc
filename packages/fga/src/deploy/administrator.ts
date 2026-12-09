// `npm run fga:administrator -- --stage <stage> <email>…`: makes the first
// Administrators of a stage with FGA, as its `deploy` client, whose
// credentials `sst shell` gives as the `FgaDeploy` link. It only grants:
// removing an Administrator is Access's job.

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { userObject } from "../model.ts";
import { type FgaDeployLink, grantFgaAdministrators } from "./index.ts";

const usage = "Usage: npm run fga:administrator -- --stage <stage> <email>...";

/**
 * The stage and emails the script was given. Throws on no stage, no email,
 * or an email FGA can't know a User by, so nothing is written.
 */
export function administratorArgs(args: string[]): {
  stage: string;
  emails: string[];
} {
  let stage: string | undefined;
  const emails: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--stage") stage = args[++i];
    else if (arg.startsWith("--stage=")) stage = arg.slice("--stage=".length);
    else emails.push(arg);
  }
  if (!stage) throw new Error(`No --stage. ${usage}`);
  if (emails.length === 0) throw new Error(`No email given. ${usage}`);
  for (const email of emails) userObject(email);
  return { stage, emails };
}

/**
 * The `FgaDeploy` link, from the environment `sst shell` gives. Throws when
 * there's none: the stage has no Auth0 FGA store.
 */
export function deployLink(
  env: Record<string, string | undefined>,
  stage: string,
): FgaDeployLink {
  const value = env.SST_RESOURCE_FgaDeploy;
  if (!value) {
    throw new Error(
      `The ${stage} stage has no FgaDeploy link: only stages with Auth0 FGA (qa, production) have one, once deployed with their FGA secrets set. Local stores get their Administrators from POC_ADMINISTRATORS.`,
    );
  }
  const { apiUrl, storeId, credentials } = JSON.parse(value) as FgaDeployLink;
  return { apiUrl, storeId, credentials };
}

/** Marks the run inside `sst shell`, so it doesn't start another. */
const inShell = "POC_FGA_ADMINISTRATOR_SHELL";

/**
 * Runs the script with `args`: outside `sst shell`, runs itself again
 * inside the stage's; inside, grants each email.
 */
export async function administrator(
  args: string[],
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  const { stage, emails } = administratorArgs(args);
  if (!env[inShell]) {
    const { status } = spawnSync(
      "npx",
      [
        "sst",
        "shell",
        "--stage",
        stage,
        "--",
        "env",
        `${inShell}=1`,
        process.execPath,
        fileURLToPath(new URL("./scripts.ts", import.meta.url)),
        ...args,
      ],
      { stdio: "inherit" },
    );
    if (status !== 0) throw new Error(`sst shell exited with ${status}`);
    return;
  }
  await grantFgaAdministrators(deployLink(env, stage), emails);
  for (const email of emails) {
    console.log(
      `FGA ${stage}: ${email.trim().toLowerCase()} is an Administrator`,
    );
  }
}

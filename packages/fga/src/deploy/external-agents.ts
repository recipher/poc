// `npm run fga:external-agents -- --stage <stage> list|add|remove …`: who
// may use External agents (ADR 0102), as the stage's `deploy` client, whose
// credentials `sst shell` gives as the `FgaDeploy` link. There's no screen
// for it. `--local`, in place of a stage, is the local OpenFGA's `dev` store.

import { fileURLToPath } from "node:url";

import { localLinks } from "../local/dev.ts";
import { openFgaAdmin } from "../local/openfga.ts";
import { namedUserObject, type StoreAdmin, writeAll } from "../local/stores.ts";
import { everyUser, externalAgentTuple } from "../model.ts";
import { deployLink } from "./administrator.ts";
import { rerunInShell, stageArgs } from "./shell.ts";

const usage =
  "Usage: npm run fga:external-agents -- (--stage <stage> | --local) (list | add <who>... | remove <who>...), where <who> is an email, or everyone";

/** What the script was asked to do. */
interface ExternalAgentsArgs {
  /** The stage, or `local`. */
  stage: string;
  local: boolean;
  command: "list" | "add" | "remove";
  /** The Users' objects, or {@link everyUser}. */
  users: string[];
}

/** `who` as typed, as FGA names them. */
function userOf(who: string): string {
  if (who === "everyone") return everyUser;
  // `user:*` is every User, so a stray `*` mustn't pass for an email.
  if (!who.includes("@")) {
    throw new Error(`"${who}" is neither an email nor everyone. ${usage}`);
  }
  return namedUserObject(who);
}

/** Reads the script's arguments. Throws on any it can't, before any write. */
export function externalAgentsArgs(args: string[]): ExternalAgentsArgs {
  const { stage, rest } = stageArgs(args);
  const local = rest.includes("--local");
  const [command, ...who] = rest.filter((arg) => arg !== "--local");
  if (local && stage) {
    throw new Error(`Give --stage or --local, not both. ${usage}`);
  }
  if (!local && !stage) throw new Error(`No --stage. ${usage}`);
  if (command !== "list" && command !== "add" && command !== "remove") {
    throw new Error(usage);
  }
  if (command === "list" && who.length > 0) throw new Error(usage);
  if (command !== "list" && who.length === 0) {
    throw new Error(`No email given. ${usage}`);
  }
  return { stage: stage ?? "local", local, command, users: who.map(userOf) };
}

const nameOf = (user: string) =>
  user === everyUser ? "every User" : user.slice("user:".length);

/** Does what was asked to the store `storeId`, printing what came of it. */
export async function runExternalAgents(
  admin: Pick<StoreAdmin, "read" | "write">,
  storeId: string,
  { stage, command, users }: ExternalAgentsArgs,
  print: (line: string) => void = console.log,
): Promise<void> {
  const listed = async () => {
    const { object, relation } = externalAgentTuple(everyUser);
    const tuples = await admin.read(storeId, { object, relation });
    return tuples.map(({ user }) => user);
  };

  if (command === "list") {
    const held = await listed();
    const emails = held
      .filter((user) => user !== everyUser)
      .map(nameOf)
      .sort();
    const who = held.includes(everyUser)
      ? "every User"
      : emails.length === 0
        ? "nobody"
        : `${emails.length} User${emails.length === 1 ? "" : "s"}`;
    print(`FGA ${stage}: ${who} may use External agents`);
    emails.forEach((email) => print(email));
    return;
  }

  const tuples = users.map(externalAgentTuple);
  await writeAll(
    admin,
    storeId,
    command === "add" ? { writes: tuples } : { deletes: tuples },
  );
  for (const user of users) {
    print(
      `FGA ${stage}: ${command === "add" ? "added" : "removed"} ${nameOf(user)}`,
    );
  }
  if (command === "remove" && (await listed()).includes(everyUser)) {
    print(
      `FGA ${stage}: every User still may use External agents: remove everyone to go back to those listed`,
    );
  }
}

/** Marks the run inside `sst shell`, so it doesn't start another. */
const inShell = "POC_FGA_EXTERNAL_AGENTS_SHELL";

/**
 * Runs the script with `args`: against a stage, runs itself again inside
 * the stage's `sst shell`, for the `deploy` client's credentials.
 */
export async function externalAgents(
  args: string[],
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  const asked = externalAgentsArgs(args);
  if (asked.local) {
    const { apiUrl, storeId } = localLinks("dev").reader;
    return runExternalAgents(openFgaAdmin(apiUrl), storeId, asked);
  }
  if (!env[inShell]) {
    rerunInShell(
      asked.stage,
      inShell,
      fileURLToPath(new URL("./external-agents-script.ts", import.meta.url)),
      args,
    );
    return;
  }
  const { apiUrl, storeId, credentials } = deployLink(env, asked.stage);
  await runExternalAgents(openFgaAdmin(apiUrl, credentials), storeId, asked);
}

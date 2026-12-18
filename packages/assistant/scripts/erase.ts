// `npm run erase -w @poc/assistant -- <sub> --table <table>`:
// erases everything the Assistant holds of one User, by their Auth0 `sub`
// (`eraseUser`, in `src/server/erase.ts`). Run by hand, on request, with
// the operator's own AWS credentials: it scans the table, which the Shell
// may not. `--endpoint` points it at DynamoDB Local instead. See the
// README's "Erasing a User".
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

import { dynamoClient } from "../src/server/client.ts";
import { eraseUser, isAuth0Sub } from "../src/server/erase.ts";

const usage =
  "Usage: npm run erase -w @poc/assistant -- <sub> --table <table> [--endpoint <url>]";

try {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      table: { type: "string" },
      endpoint: { type: "string" },
    },
  });
  const [userSub, ...rest] = positionals;
  const { table, endpoint } = values;
  if (!userSub || rest.length > 0 || !table) throw new Error(usage);
  if (!isAuth0Sub(userSub)) {
    throw new Error(
      `“${userSub}” isn’t an Auth0 sub, such as “auth0|64f0c1…”: find the User’s in Auth0, as user_id.`,
    );
  }

  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const typed = await prompt.question(
    `Erase everything the Assistant holds of ${userSub} in ${table}${endpoint ? ` at ${endpoint}` : ""}? It can’t be undone. Type “erase” to go on: `,
  );
  prompt.close();
  if (typed.trim() !== "erase") throw new Error("Nothing erased.");

  const client = dynamoClient(endpoint);
  try {
    const erased = await eraseUser(client, table, userSub);
    console.log(
      [
        `Erased ${userSub} from ${table}:`,
        `- ${erased.conversations} of their Conversations, with everything in them`,
        `- ${erased.dailyLimitCounters} of their Daily limit counters`,
        `- ${erased.impersonatorMessages} messages they sent as an Impersonator, in ${erased.impersonatedConversations} other Users’ Conversations, with ${erased.impersonatorReplies} replies, ${erased.impersonatorToolCalls} tool calls and ${erased.impersonatorProposals} Proposals`,
        `- ${erased.emptiedConversations} of those Conversations whole, as nothing else was in them`,
      ].join("\n"),
    );
  } catch (error) {
    console.error("Run it again: it deletes whatever a stopped run left.");
    throw error;
  } finally {
    client.destroy();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

// `npm run erase -w @poc/assistant -- <sub> --table <table>`:
// erases everything the Assistant holds of one User, by their Auth0 `sub`
// (`findUser` then `eraseFound`, in `src/server/erase.ts`). It says how
// much it found before it asks, and with `--dry-run` stops there, having
// deleted nothing. Run by hand, on request, with the operator's own AWS
// credentials: it scans the table, which the Shell may not. `--endpoint`
// points it at DynamoDB Local instead. See the README's "Erasing a User".
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

import { dynamoClient } from "../src/server/client.ts";
import {
  type Erased,
  eraseFound,
  findUser,
  isAuth0Sub,
} from "../src/server/erase.ts";

const usage =
  "Usage: npm run erase -w @poc/assistant -- <sub> --table <table> [--dry-run] [--endpoint <url>]";

/** The counts, a line each: never what a Conversation says. */
const lines = (counts: Erased) => [
  `- ${counts.conversations} of their Conversations, with everything in them`,
  `- ${counts.dailyLimitCounters} of their Daily limit counters`,
  `- ${counts.impersonatorMessages} messages they sent as an Impersonator, in ${counts.impersonatedConversations} other Users’ Conversations, with ${counts.impersonatorReplies} replies, ${counts.impersonatorToolCalls} tool calls and ${counts.impersonatorProposals} Proposals`,
  `- ${counts.emptiedConversations} of those Conversations whole, as nothing else was in them`,
];

try {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      table: { type: "string" },
      endpoint: { type: "string" },
      "dry-run": { type: "boolean" },
    },
  });
  const [userSub, ...rest] = positionals;
  const { table, endpoint, "dry-run": dryRun } = values;
  if (!userSub || rest.length > 0 || !table) throw new Error(usage);
  if (!isAuth0Sub(userSub)) {
    throw new Error(
      `“${userSub}” isn’t an Auth0 sub, such as “auth0|64f0c1…”: find the User’s in Auth0, as user_id.`,
    );
  }

  const client = dynamoClient(endpoint);
  try {
    const found = await findUser(client, table, userSub);
    console.log(
      [
        `Found of ${userSub} in ${table}${dryRun ? ", which erasing would delete" : ""}:`,
        ...lines(found.counts),
      ].join("\n"),
    );
    if (dryRun) {
      console.log("A dry run: nothing was deleted.");
    } else if (found.nothing) {
      console.log("Nothing to erase: nothing was deleted.");
    } else {
      const prompt = createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      const typed = await prompt.question(
        `Erase everything the Assistant holds of ${userSub} in ${table}${endpoint ? ` at ${endpoint}` : ""}? It can’t be undone. Type “erase” to go on: `,
      );
      prompt.close();
      if (typed.trim() !== "erase") throw new Error("Nothing erased.");

      try {
        const erased = await eraseFound(client, table, found);
        console.log(
          [`Erased ${userSub} from ${table}:`, ...lines(erased)].join("\n"),
        );
      } catch (error) {
        console.error("Run it again: it deletes whatever a stopped run left.");
        throw error;
      }
    }
  } finally {
    client.destroy();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

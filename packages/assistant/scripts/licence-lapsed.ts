// `npm run licence-lapsed -w @poc/assistant -- --table <table>`:
// deletes every Conversation that carried Holidays' data, once the
// HolidayAPI licence has lapsed (`deleteHolidaysConversations`, in
// `src/server/holidays-licence.ts`). Run by hand, with the operator's own
// AWS credentials: it scans the table, which the Shell may not. `--endpoint`
// points it at DynamoDB Local instead. See the README's "Licence lapsed".
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

import { dynamoClient } from "../src/server/client.ts";
import { deleteHolidaysConversations } from "../src/server/holidays-licence.ts";

const usage =
  "Usage: npm run licence-lapsed -w @poc/assistant -- --table <table> [--endpoint <url>]";

try {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      table: { type: "string" },
      endpoint: { type: "string" },
    },
  });
  const { table, endpoint } = values;
  if (positionals.length > 0 || !table) throw new Error(usage);

  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const typed = await prompt.question(
    `Delete every Conversation that carried Holidays’ data from ${table}${endpoint ? ` at ${endpoint}` : ""}? It can’t be undone. Type “delete” to go on: `,
  );
  prompt.close();
  if (typed.trim() !== "delete") throw new Error("Nothing deleted.");

  const client = dynamoClient(endpoint);
  try {
    const conversations = await deleteHolidaysConversations(client, table);
    console.log(
      `Deleted ${conversations} Conversations that carried Holidays’ data from ${table}, with everything in them.`,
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

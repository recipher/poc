// `npm run licence-lapsed -w @poc/assistant -- --table <table> [--dry-run]`:
// deletes every Conversation that carried Holidays' data, once the
// HolidayAPI licence has lapsed (`lapseLicence`, in
// `src/server/holidays-licence.ts`). It says what it found first, and with
// `--dry-run` stops there. Run by hand, with the operator's own AWS
// credentials: it scans the table, which the Shell may not. `--endpoint`
// points it at DynamoDB Local instead. See the README's "Licence lapsed".
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

import { dynamoClient } from "../src/server/client.ts";
import { lapseLicence } from "../src/server/holidays-licence.ts";

const usage =
  "Usage: npm run licence-lapsed -w @poc/assistant -- --table <table> [--dry-run] [--endpoint <url>]";

try {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      table: { type: "string" },
      endpoint: { type: "string" },
      "dry-run": { type: "boolean", default: false },
    },
  });
  const { table, endpoint } = values;
  if (positionals.length > 0 || !table) throw new Error(usage);

  if (endpoint) console.log(`At ${endpoint}.`);
  const client = dynamoClient(endpoint);
  try {
    const outcome = await lapseLicence(client, table, {
      dryRun: values["dry-run"],
      confirm: async (question) => {
        const prompt = createInterface({
          input: process.stdin,
          output: process.stdout,
        });
        try {
          return await prompt.question(question);
        } finally {
          prompt.close();
        }
      },
      say: (line) => console.log(line),
    });
    if (outcome === "not-confirmed") process.exitCode = 1;
  } catch (error) {
    console.error(
      "Run it again: it deletes whatever a stopped run left, and a dry run deletes nothing.",
    );
    throw error;
  } finally {
    client.destroy();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

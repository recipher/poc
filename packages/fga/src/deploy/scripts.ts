// The root's `npm run fga:administrator -- --stage <stage> <email>…`.

import { administrator } from "./administrator.ts";

try {
  await administrator(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

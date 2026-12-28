// Runs a command, Files' dev server, with the stand-in scanner beside it for
// as long as it runs: `sst dev`, Isolation and e2e all start Files this way,
// so what's sent never waits for a scanner nobody started.
//
//   tsx scanner/run.ts [--e2e] <command> [arguments]
import { spawn } from "node:child_process";

import { createDb } from "@poc/db";
import { Resource } from "sst";

import { filesUserLister } from "../app/lib/fga.server.ts";
import { publisher } from "../app/lib/publisher.server.ts";
import type { DB } from "../db/types.ts";
import { devTimes, e2eTimes, startScanner } from "./scanner.ts";

const args = process.argv.slice(2);
const e2e = args[0] === "--e2e";
const [command, ...rest] = e2e ? args.slice(1) : args;
if (!command) {
  console.error("Usage: tsx scanner/run.ts [--e2e] <command> [arguments]");
  process.exit(1);
}

const storage = Resource.FilesStorage;
if (!storage.endpoint) {
  throw new Error("The stand-in scanner scans the local storage alone");
}
startScanner({
  db: createDb<DB>(Resource.FilesDatabase),
  storage,
  lister: filesUserLister,
  publisher,
  times: e2e ? e2eTimes : devTimes,
});

const child = spawn(command, rest, { stdio: "inherit" });
child.on("error", (error) => {
  console.error(`Couldn't run ${command}: ${error.message}`);
  process.exit(1);
});
child.on("exit", (code) => process.exit(code ?? 1));
// The command stops first, then this with it.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.on(signal, () => child.kill(signal));
}

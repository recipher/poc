// `npm run storage:check`: tries a deployed stage's storage and scanning with
// made-up files (`check.ts`), under `sst shell`, which gives it the stage's
// links, and as you, with your own AWS credentials. It says what it will do,
// asks first, and never runs on production. Exits with 1 if a check fails.
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

import {
  CloudWatchLogsClient,
  paginateFilterLogEvents,
} from "@aws-sdk/client-cloudwatch-logs";
import {
  DescribeRuleCommand,
  EventBridgeClient,
  TestEventPatternCommand,
} from "@aws-sdk/client-eventbridge";
import {
  GetMalwareProtectionPlanCommand,
  GuardDutyClient,
  SendObjectMalwareScanCommand,
} from "@aws-sdk/client-guardduty";
import { Resource } from "sst";

import { storageClient } from "../app/data/file-storage.server.ts";
import { readScanResultLine } from "../app/data/guardduty.server.ts";
import { guardDutyMessage } from "../scanner/guardduty-message.ts";
import { type CheckedStage, checkStorage, plan, whyNot } from "./check.ts";

/** This stage, by its links. Asks AWS nothing until it's used. */
function deployedStage(): CheckedStage {
  const link = Resource.FilesStorage;
  const { keyArn, planId, ruleName, logGroup } = Resource.FilesStorageCheck;
  const { region } = link;
  const guardDuty = new GuardDutyClient({ region });
  const logs = new CloudWatchLogsClient({ region });
  const events = new EventBridgeClient({ region });
  return {
    link,
    origin: new URL(Resource.Files.url).origin,
    keyArn,
    s3: storageClient(link),
    fetch,
    async scannerStatus() {
      const { Status } = await guardDuty.send(
        new GetMalwareProtectionPlanCommand({
          MalwareProtectionPlanId: planId,
        }),
      );
      return Status ?? "unknown";
    },
    async scanAgain(key) {
      await guardDuty.send(
        new SendObjectMalwareScanCommand({
          S3Object: { Bucket: link.bucket, Key: key },
        }),
      );
    },
    async answers(prefix, since) {
      const pages = paginateFilterLogEvents(
        { client: logs },
        {
          logGroupName: logGroup,
          startTime: since.getTime(),
          filterPattern: `"${prefix}"`,
        },
      );
      const answers = [];
      for await (const { events = [] } of pages) {
        for (const { message = "" } of events) {
          const answer = readScanResultLine(message);
          if (answer) answers.push(answer);
        }
      }
      return answers;
    },
    async hears(bucket) {
      const { EventPattern } = await events.send(
        new DescribeRuleCommand({ Name: ruleName }),
      );
      const { Result = false } = await events.send(
        new TestEventPatternCommand({
          EventPattern,
          Event: JSON.stringify(
            guardDutyMessage(
              { bucket, key: "storage-check" },
              { status: "NO_THREATS_FOUND" },
            ),
          ),
        }),
      );
      return Result;
    },
  };
}

async function agreed(): Promise<boolean> {
  const terminal = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    return /^y(es)?$/i.test(
      (await terminal.question("\nGo on? (y/N) ")).trim(),
    );
  } finally {
    terminal.close();
  }
}

async function main() {
  const { values } = parseArgs({ options: { yes: { type: "boolean" } } });
  const { stage } = Resource.App;
  const refusal = whyNot(
    stage,
    "FilesStorage" in Resource ? Resource.FilesStorage : undefined,
  );
  if (refusal) throw new Error(refusal);
  if (!Resource.FilesStorageCheck.planId) {
    throw new Error(
      "This stage was deployed with FILES_SCANNER=off, so nothing scans its files. Remove it from its .env file and deploy Files first.",
    );
  }

  const checked = deployedStage();
  console.log(plan(checked, stage));
  if (!values.yes && !(await agreed())) {
    console.log("Nothing was done.");
    return;
  }

  // The first Ctrl-C stops it, and it still cleans up.
  const stopping = new AbortController();
  process.once("SIGINT", () => stopping.abort(new Error("Stopped")));
  const findings = await checkStorage(checked, {
    log: console.log,
    signal: stopping.signal,
  });
  const failed = findings.filter(({ outcome }) => outcome === "fail");
  const passed = findings.filter(({ outcome }) => outcome === "pass");
  console.log(`\n${passed.length} passed, ${failed.length} failed.`);
  for (const { what } of failed) console.log(`  FAIL  ${what}`);
  if (failed.length > 0) process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

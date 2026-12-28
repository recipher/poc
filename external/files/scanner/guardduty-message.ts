// GuardDuty's message about one file, every field of it as AWS documents:
// https://docs.aws.amazon.com/guardduty/latest/ug/monitor-with-eventbridge-s3-malware-protection.html
// For the stand-in scanner, and for the tests of what Files does with one.
import { randomUUID } from "node:crypto";

import {
  type GuardDutyResult,
  guardDutySource,
  scanResultDetailType,
  scanStatuses,
} from "../app/data/guardduty.server.ts";

/** What it says of a file. */
export interface GuardDutyAnswer {
  status: GuardDutyResult;
  /** The malware's name, with `THREATS_FOUND`. */
  malware?: string;
  /** Why it skipped the file, with `UNSUPPORTED` and `ACCESS_DENIED`. */
  reasons?: string[];
}

/** The message that says `answer` of the file `key` in `bucket`. */
export function guardDutyMessage(
  { bucket, key }: { bucket: string; key: string },
  { status, malware, reasons }: GuardDutyAnswer,
) {
  return {
    version: "0",
    id: randomUUID(),
    "detail-type": scanResultDetailType,
    source: guardDutySource,
    account: "111122223333",
    time: new Date().toISOString(),
    region: "eu-west-2",
    resources: [
      "arn:aws:guardduty:eu-west-2:111122223333:malware-protection-plan/b4c7f464ab3a4EXAMPLE",
    ],
    detail: {
      schemaVersion: "1.0",
      scanStatus: scanStatuses[status],
      resourceType: "S3_OBJECT",
      s3ObjectDetails: {
        bucketName: bucket,
        objectKey: key,
        eTag: "ASIAI44QH8DHBEXAMPLE",
        versionId: null,
        s3Throttled: false,
      },
      scanResultDetails: {
        scanResultStatus: status,
        threats: malware
          ? [
              {
                name: malware,
                source: "AMAZON",
                itemDetails: [{ hash: "e3b0c44298fc1c14", itemPath: key }],
              },
            ]
          : null,
        statusReasons: reasons ?? null,
      },
    },
  };
}

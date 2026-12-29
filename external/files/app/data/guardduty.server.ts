// GuardDuty Malware Protection for S3's answer about one file, as EventBridge
// carries it:
// https://docs.aws.amazon.com/guardduty/latest/ug/monitor-with-eventbridge-s3-malware-protection.html
import { z } from "zod";

import type { ScanResult } from "../lib/transfers.ts";

export const guardDutySource = "aws.guardduty";
export const scanResultDetailType =
  "GuardDuty Malware Protection Object Scan Result";

export const scanTag = "GuardDutyMalwareScanStatus";

export const scanStatuses = {
  NO_THREATS_FOUND: "COMPLETED",
  THREATS_FOUND: "COMPLETED",
  UNSUPPORTED: "SKIPPED",
  ACCESS_DENIED: "SKIPPED",
  FAILED: "FAILED",
} as const;

export type GuardDutyResult = keyof typeof scanStatuses;

const detailSchema = z.object({
  s3ObjectDetails: z.object({
    bucketName: z.string(),
    objectKey: z.string(),
  }),
  scanResultDetails: z.object({
    scanResultStatus: z.enum(
      Object.keys(scanStatuses) as [GuardDutyResult, ...GuardDutyResult[]],
    ),
    threats: z.array(z.object({ name: z.string() })).nullish(),
    statusReasons: z.array(z.string()).nullish(),
  }),
});

/**
 * A scan result as one line of the log, which `npm run storage:check` reads
 * back: the time GuardDuty gave it, the file's random key, and its answer.
 */
export function scanResultLine(message: { time?: string; detail: unknown }) {
  const { s3ObjectDetails, scanResultDetails } = detailSchema.parse(
    message.detail,
  );
  const { scanResultStatus, statusReasons } = scanResultDetails;
  return [
    scanLinePrefix,
    message.time,
    s3ObjectDetails.objectKey,
    scanResultStatus,
    ...(statusReasons ?? []),
  ].join(" ");
}

export const scanLinePrefix = "Scan result:";

export function readScanResultLine(line: string) {
  const at = line.indexOf(scanLinePrefix);
  if (at === -1) return undefined;
  const [time, key, status, ...reasons] = line
    .slice(at + scanLinePrefix.length)
    .trim()
    .split(/\s+/);
  if (!time || !key || !status) return undefined;
  return { at: new Date(time), key, status, reasons };
}

export interface ScanAnswer {
  bucket: string;
  key: string;
  result: ScanResult;
  malware: string | null;
}

export function readScanResult(detail: unknown): ScanAnswer {
  const {
    s3ObjectDetails: { bucketName, objectKey },
    scanResultDetails: { scanResultStatus, threats, statusReasons },
  } = detailSchema.parse(detail);
  const answer = { bucket: bucketName, key: objectKey, malware: null };
  switch (scanResultStatus) {
    case "NO_THREATS_FOUND":
      return { ...answer, result: "clean" };
    case "THREATS_FOUND":
      return {
        ...answer,
        result: "infected",
        malware: threats?.[0]?.name ?? null,
      };
    case "UNSUPPORTED":
      return {
        ...answer,
        result: statusReasons?.includes("PASSWORD_PROTECTED")
          ? "password"
          : "unreadable",
      };
    // It couldn't get at the file, which says nothing of the file itself.
    case "ACCESS_DENIED":
    case "FAILED":
      return { ...answer, result: "failed" };
  }
}

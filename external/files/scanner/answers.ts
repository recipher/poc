// What the stand-in scanner says of a file, going by its contents alone, as
// GuardDuty never sees its name.
import type { GuardDutyAnswer } from "./guardduty-message.ts";

/**
 * EICAR, the standard harmless test virus, in two halves: whole, it would
 * have a virus checker quarantine this file.
 */
export const eicar = [
  "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR",
  "-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*",
].join("");

const clean: GuardDutyAnswer = { status: "NO_THREATS_FOUND" };

/** What a file's first line may ask for. No answer is `undefined`. */
const asked: Record<string, GuardDutyAnswer | undefined> = {
  clean,
  "can't scan": {
    status: "UNSUPPORTED",
    reasons: ["EXTRACTION_RATIO_LIMIT_EXCEEDED"],
  },
  failed: { status: "FAILED" },
  "no answer": undefined,
};

/** `Scan: failed`, or `Scan: failed then clean`. */
const askedLine = /^scan: (.+?)(?: then (.+))?$/i;

/**
 * The answer to scan `turn` of a file holding `contents`, 0 being the first,
 * or `undefined` for none at all.
 */
export function answerFor(
  contents: Buffer,
  turn: 0 | 1,
): GuardDutyAnswer | undefined {
  if (contents.includes(eicar)) {
    return {
      status: "THREATS_FOUND",
      malware: "EICAR-Test-File (not a virus)",
    };
  }
  const [firstLine = ""] = contents.subarray(0, 100).toString().split(/\r?\n/);
  const [, first, second] = askedLine.exec(firstLine.trim()) ?? [];
  const word = (turn === 1 ? second : undefined) ?? first;
  const key = word?.toLowerCase().replace("’", "'");
  return key !== undefined && key in asked ? asked[key] : clean;
}

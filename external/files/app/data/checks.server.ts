// The delayed checks of a Transfer that's Checking (ADR 0112): when each is
// due, and how one is asked for, so that nothing polls the database.

/** How long after a Transfer is sent each thing happens, in milliseconds. */
export interface CheckingTimes {
  /** It stays Checking at least this long, however fast its scan. */
  minimum: number;
  /** A file with no answer by now is scanned once more. */
  secondScan: number;
  /** A Transfer still Checking now is Refused. */
  refusal: number;
}

const minute = 60 * 1000;

/** Every deployed stage's. Only the stand-in scanner takes others. */
export const deployedTimes: CheckingTimes = {
  minimum: 2 * minute,
  secondScan: 15 * minute,
  refusal: 30 * minute,
};

export interface Checks {
  /**
   * Has the Transfer `transferId` checked in `delay` milliseconds, or sooner:
   * a check that comes early asks for another.
   */
  schedule(transferId: string, delay: number): Promise<void>;
}

const checkSource = "files";
const checkDetailType = "Check transfer";

/** The message a delayed check is, shaped as the scanner's own are. */
export const checkMessage = (transferId: string) => ({
  source: checkSource,
  "detail-type": checkDetailType,
  detail: { transferId },
});

/** Whether a message is a delayed check. */
export const isCheck = (message: {
  source: string;
  "detail-type": string;
}): boolean =>
  message.source === checkSource && message["detail-type"] === checkDetailType;

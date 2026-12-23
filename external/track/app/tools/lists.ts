/**
 * The most Pay runs a page of `track_find_pay_runs` holds: fewer than
 * `listSize`, since each carries six names (its Pay group's, Legal
 * Entity's, Account's, Operations team's, Payroll provider's and next
 * Milestone's) and six ids, and 25 such rows could pass the Shell's limit
 * on a result (`resultLimitBytes`), which the model can't narrow its way
 * out of.
 */
export const toolPageSize = 10;

/**
 * The most a name takes in a result, in bytes as JSON. A legal name may be
 * 200 characters of several bytes each, so a page whose rows each carry
 * six could otherwise pass the Shell's limit on a result.
 */
export const nameBytes = 120;

/**
 * The most a Milestone's reason takes in a result, in bytes as JSON:
 * every reason of 200 characters, the most it may hold, that are one byte
 * each, is carried whole.
 */
export const reasonBytes = 200;

const encoder = new TextEncoder();
/** What `text` takes inside a JSON string, in bytes. */
const jsonBytes = (text: string) =>
  encoder.encode(JSON.stringify(text)).length - 2;

/**
 * `name` as a result carries it: whole where it fits in `bytes`, and
 * otherwise as many of its first characters as fit, then "…". The whole
 * of it is on the page the Pay run's link opens.
 */
export function shortName(name: string, bytes = nameBytes): string {
  if (jsonBytes(name) <= bytes) return name;
  const room = bytes - jsonBytes("…");
  let kept = "";
  let used = 0;
  for (const character of name) {
    used += jsonBytes(character);
    if (used > room) break;
    kept += character;
  }
  return `${kept}…`;
}

// The public `qa.testglobal.net` zone, pinned because the account also holds
// its parent, `testglobal.net`.
const qaZone = "Z02698343MTWGK6697R45";

/**
 * The custom domain for an app: `poc-<name>.qa.testglobal.net` on the `qa`
 * stage, none elsewhere, so other stages use their CloudFront URLs. The `poc-`
 * prefix keeps clear of other teams' records in the shared zone.
 */
export function domain(name: string) {
  if ($app.stage !== "qa") return undefined;
  return {
    name: `poc-${name}.qa.testglobal.net`,
    dns: sst.aws.dns({ zone: qaZone }),
  };
}

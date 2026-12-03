// The public `qa.testglobal.net` zone, pinned because the account also holds
// its parent, `testglobal.net`.
const qaZone = "Z02698343MTWGK6697R45";

/**
 * An app's hostname: `poc-<name>.qa.testglobal.net` on the `qa` stage, none
 * elsewhere, so other stages use their CloudFront URLs. The `poc-` prefix keeps
 * clear of other teams' records in the shared zone.
 */
function hostname(name: string) {
  return $app.stage === "qa" ? `poc-${name}.qa.testglobal.net` : undefined;
}

/** The custom domain for an app, if its stage has one. */
export function domain(name: string) {
  const host = hostname(name);
  return host && { name: host, dns: sst.aws.dns({ zone: qaZone }) };
}

/**
 * The shell's URL, worked out up front so the apps can be given it without
 * linking the shell, which links them. Undefined on deployed stages without a domain, where
 * the apps have no shell to talk to and refuse to be framed, so the shell can't show
 * them there.
 */
export function shellUrl() {
  if ($dev) return "http://localhost:5173";
  const host = hostname("platform");
  return host && `https://${host}`;
}

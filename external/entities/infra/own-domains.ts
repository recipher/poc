/**
 * Our own email domains on every stage not named below: personal ones, and
 * the test harness's.
 */
const everywhereElse = ["recipher.co.uk"];

/** Our own email domains, by deployed stage. */
const byStage: Record<string, readonly string[]> = {
  qa: ["recipher.co.uk"],
  production: ["recipher.co.uk"],
};

/**
 * `OWN_EMAIL_DOMAINS` on `stage`: the domains an email must be at to join
 * an Operations team (ADR 0109) or an Internal payroll provider, and may not
 * be listed on an External one (ADR 0110), comma-separated, for the site,
 * which adds members, and the subscriber, which moves or ends a membership on an Email
 * change. Each is matched whole: a subdomain is another domain. Taking one
 * off ends nobody's membership by itself.
 */
export function ownDomainsEnvironment(stage: string) {
  return {
    OWN_EMAIL_DOMAINS: (byStage[stage] ?? everywhereElse).join(","),
  };
}

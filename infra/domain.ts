// The public `qa.testglobal.net` zone, pinned because the account also holds
// its parent, `testglobal.net`.
export const qaZone = "Z02698343MTWGK6697R45";

/** The packages: the Shell and the three Apps. */
export type Package = "shell" | "home" | "worker" | "account";

/**
 * Each package's hostname label, and its fixed dev port, which matches the
 * port in that package's `vite.config.ts`.
 */
const packages: Record<Package, { label: string; port: number }> = {
  shell: { label: "platform", port: 5173 },
  home: { label: "home", port: 5174 },
  worker: { label: "worker", port: 5175 },
  account: { label: "account", port: 5176 },
};

/**
 * A hostname under the pinned zone: `poc-<label>.qa.testglobal.net` on the
 * `qa` stage, none elsewhere, so other stages use their CloudFront URLs. The
 * `poc-` prefix keeps clear of other teams' records in the shared zone.
 */
export function hostname(label: string) {
  return $app.stage === "qa" ? `poc-${label}.qa.testglobal.net` : undefined;
}

/** The custom domain for an app, if its stage has one. */
export function domain(name: string) {
  const host = hostname(name);
  return host && { name: host, dns: sst.aws.dns({ zone: qaZone }) };
}

/**
 * A package's URL, worked out up front: its fixed port in dev, its domain on
 * `qa`. Undefined on deployed stages without a domain, whose CloudFront URLs
 * aren't known until they deploy.
 */
export function packageUrl(name: Package) {
  const { label, port } = packages[name];
  if ($dev) return `http://localhost:${port}`;
  const host = hostname(label);
  return host && `https://${host}`;
}

/**
 * The shell's URL, worked out up front so the apps can be given it without
 * linking the shell, which links them. Undefined on deployed stages without a domain, where
 * the apps have no shell to talk to and refuse to be framed, so the shell can't show
 * them there.
 */
export function shellUrl() {
  return packageUrl("shell");
}

// The `qa` stage's public zone, delegated to this account from
// `qa.testglobal.net`, which lives in an account we can't deploy to.
export const qaZoneName = "poc.qa.testglobal.net";

let qaZoneId: $util.Output<string> | undefined;

/**
 * The `qa` zone's ID, looked up by name on first use: only `qa` has a domain,
 * and other stages can't see the zone.
 */
export function qaZone() {
  return (qaZoneId ??= aws.route53.getZoneOutput({
    name: qaZoneName,
    privateZone: false,
  }).zoneId);
}

/** The packages: the Shell and the Platform Apps. */
export type Package =
  | "shell"
  | "home"
  | "worker"
  | "account"
  | "access"
  | "service"
  | "inbox"
  | "settings";

/**
 * The admitted External Apps (ADR 0023). Each deploys from its own SST app,
 * in `external/<slug>/`, and computes its URLs by the same convention.
 */
export type ExternalApp = "holidays" | "entities" | "time" | "track" | "files";

/** What has a hostname: the Shell, the Platform Apps and the External Apps. */
export type Host = Package | ExternalApp;

/**
 * Each host's hostname label, and its fixed dev port, which matches the port
 * in that package's `vite.config.ts` (Access's and the Inbox's `dev`
 * scripts), or in the External App's own.
 */
const hosts: Record<Host, { label: string; port: number }> = {
  shell: { label: "platform", port: 5173 },
  home: { label: "home", port: 5174 },
  worker: { label: "worker", port: 5175 },
  account: { label: "account", port: 5176 },
  access: { label: "access", port: 5177 },
  service: { label: "service", port: 5178 },
  inbox: { label: "inbox", port: 5179 },
  holidays: { label: "holidays", port: 5180 },
  settings: { label: "settings", port: 5181 },
  entities: { label: "entities", port: 5182 },
  time: { label: "time", port: 5183 },
  track: { label: "track", port: 5184 },
  // 5185 is the local gateway's stub (packages/gateway/src/local.ts).
  files: { label: "files", port: 5186 },
};

/**
 * A hostname under the `qa` zone: `<label>.poc.qa.testglobal.net` on the
 * `qa` stage, none elsewhere, so other stages use their CloudFront URLs.
 */
export function hostname(label: string) {
  return $app.stage === "qa" ? `${label}.${qaZoneName}` : undefined;
}

/** The custom domain for an app, if its stage has one. */
export function domain(name: string) {
  const host = hostname(name);
  return host && { name: host, dns: sst.aws.dns({ zone: qaZone() }) };
}

/**
 * The MCP gateway's address (ADR 0101), exactly as a User enters it in an
 * External agent and as its tokens name it. It has a path, since a bare host
 * may or may not gain a slash on the way. Undefined on every stage but `qa`:
 * the rest share a tenant, which can hold one import of Claude.
 */
export function gatewayUrl() {
  const host = hostname("mcp");
  return host && `https://${host}/mcp`;
}

/**
 * A package's URL under `sst dev`: its own `poc.localhost` hostname, on the
 * fixed port in its `vite.config.ts`. Its own hostname, as on `qa`, keeps
 * each package's cookies to itself: on one shared `localhost`, every request
 * carried every package's Auth0 Session and passed the dev servers' 16 KB
 * limit on headers.
 */
export function devUrl(name: Host) {
  const { label, port } = hosts[name];
  return `http://${label}.poc.localhost:${port}`;
}

/**
 * A package's or External App's URL, worked out up front: its `devUrl` in
 * dev, its domain on `qa`. Undefined on deployed stages without a domain,
 * whose CloudFront URLs aren't known until they deploy.
 */
export function hostUrl(name: Host) {
  if ($dev) return devUrl(name);
  const host = hostname(hosts[name].label);
  return host && `https://${host}`;
}

/**
 * Every App's URL, by slug, for the gateway: one with none is left out. All
 * of them, so that an App added later needs nothing here.
 */
export function appUrls() {
  const slugs = Object.keys(hosts) as Host[];
  return Object.fromEntries(
    slugs.flatMap((slug) => {
      const url = slug !== "shell" && hostUrl(slug);
      return url ? [[slug, url]] : [];
    }),
  );
}

/**
 * The shell's URL, worked out up front so the apps can be given it without
 * linking the shell, which links them. Undefined on deployed stages without a domain, where
 * the apps have no shell to talk to and refuse to be framed, so the shell can't show
 * them there.
 */
export function shellUrl() {
  return hostUrl("shell");
}

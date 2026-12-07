// The platform's hostname convention (its `infra/domain.ts`), for the two
// hosts Holidays needs: its own and the Shell's. Holidays' label and port are
// the ones its Admission gave it there, and its `vite.config.ts` serves on.

/**
 * The `qa` stage's public zone, as the platform names it. It's in the
 * platform's AWS account, which Holidays deploys to as well, so Holidays adds
 * its own record there.
 */
export const qaZoneName = "poc.qa.testglobal.net";

let qaZoneId: $util.Output<string> | undefined;

/**
 * The `qa` zone's ID, looked up by name on first use, as the platform looks
 * it up: only `qa` has a domain, and other stages can't see the zone.
 */
function qaZone() {
  return (qaZoneId ??= aws.route53.getZoneOutput({
    name: qaZoneName,
    privateZone: false,
  }).zoneId);
}

/** Each host's hostname label, and its fixed dev port. */
const hosts = {
  shell: { label: "platform", port: 5173 },
  holidays: { label: "holidays", port: 5180 },
};

type Host = keyof typeof hosts;

/**
 * A host's hostname under the `qa` zone: `<label>.poc.qa.testglobal.net` on
 * the `qa` stage, none elsewhere.
 */
function hostname(name: Host) {
  return $app.stage === "qa" ? `${hosts[name].label}.${qaZoneName}` : undefined;
}

/**
 * Holidays' own domain on `qa`, `holidays.poc.qa.testglobal.net`: SST issues
 * its certificate and adds its DNS record in the `qa` zone. None elsewhere.
 */
export function domain() {
  const host = hostname("holidays");
  return host && { name: host, dns: sst.aws.dns({ zone: qaZone() }) };
}

/** A host's URL under `sst dev`: its own `poc.localhost` hostname and port. */
export function devUrl(name: Host) {
  const { label, port } = hosts[name];
  return `http://${label}.poc.localhost:${port}`;
}

/**
 * A host's URL, worked out up front: its `devUrl` in dev, its hostname
 * under the `qa` zone on `qa`. Undefined on deployed stages without a domain.
 */
export function hostUrl(name: Host) {
  if ($dev) return devUrl(name);
  const host = hostname(name);
  return host && `https://${host}`;
}

// The platform's hostname convention (its `infra/domain.ts`), for the two
// hosts Holidays needs: its own and the Shell's. Holidays' label and port are
// the ones its Admission gave it there, and its `vite.config.ts` serves on.

/** The `qa` stage's public zone, as the platform names it. */
export const qaZoneName = "poc.qa.testglobal.net";

/** Each host's hostname label, and its fixed dev port. */
const hosts = {
  shell: { label: "platform", port: 5173 },
  holidays: { label: "holidays", port: 5180 },
};

type Host = keyof typeof hosts;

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
  return $app.stage === "qa"
    ? `https://${hosts[name].label}.${qaZoneName}`
    : undefined;
}

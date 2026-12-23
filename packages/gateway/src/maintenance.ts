import {
  type MaintenanceFetch,
  maintenanceReader,
  maintenanceSource,
} from "@poc/auth/maintenance";

/** How long a read of the switch is waited for, in ms. */
const readWaitMs = 1_000;

/**
 * The Maintenance switch's reader, waiting `waitMs` at most for a read, which
 * a call waits for too. A read that takes longer has failed: the reader keeps
 * what it last read, and reads again 30 seconds later.
 */
export function timelyMaintenance({
  fetch = maintenanceSource(),
  waitMs = readWaitMs,
}: { fetch?: MaintenanceFetch; waitMs?: number } = {}) {
  return maintenanceReader({
    fetch: () => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`No answer in ${waitMs} ms`)),
          waitMs,
        );
      });
      return Promise.race([fetch(), late]).finally(() => clearTimeout(timer));
    },
  });
}

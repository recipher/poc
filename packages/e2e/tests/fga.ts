// The suite's reads and writes of the local OpenFGA's `e2e` store, for
// tests that set an Administrator up, or check what a User may see.

import {
  ClientWriteRequestOnDuplicateWrites,
  ClientWriteRequestOnMissingDeletes,
} from "@openfga/sdk";
import {
  fgaAsker,
  fgaReader,
  fgaWriteClient,
  platform,
  userObject,
} from "@poc/fga";
import { localLinks } from "@poc/fga/local";

/** The tuple making `email` an Administrator. */
const administrator = (email: string) => ({
  user: userObject(email),
  relation: "administrator",
  object: platform,
});

/** A writer to the e2e store, which ignores a duplicate or a missing tuple. */
async function write(writes: string[], deletes: string[]) {
  const client = fgaWriteClient(localLinks("e2e").writer, { maxRetry: 3 });
  await client.write(
    {
      writes: writes.map(administrator),
      deletes: deletes.map(administrator),
    },
    {
      conflict: {
        onDuplicateWrites: ClientWriteRequestOnDuplicateWrites.Ignore,
        onMissingDeletes: ClientWriteRequestOnMissingDeletes.Ignore,
      },
    },
  );
}

/** Makes each of `emails` an Administrator, in the e2e store. */
export const grantAdministrator = (...emails: string[]) => write(emails, []);

/** Makes none of `emails` an Administrator, in the e2e store. */
export const revokeAdministrator = (...emails: string[]) => write([], emails);

/**
 * Whether FGA says the User with `email` can see `app`, asked at higher
 * consistency, past the local OpenFGA's check cache.
 */
export function canView(email: string, app: string) {
  const client = fgaReader(localLinks("e2e").reader);
  return fgaAsker({ client, email }).check(`app:${app}`, "can_view", {
    mutation: true,
  });
}

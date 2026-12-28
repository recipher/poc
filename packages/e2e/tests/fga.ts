// The suite's reads and writes of the local OpenFGA's `e2e` store, for
// tests that set an Administrator up, or check what a User may see.

import {
  ClientWriteRequestOnDuplicateWrites,
  ClientWriteRequestOnMissingDeletes,
} from "@openfga/sdk";
import {
  externalAgentTuple,
  fgaAsker,
  fgaReader,
  fgaWriteClient,
  platform,
  type Tuple,
  userObject,
} from "@poc/fga";
import { localLinks } from "@poc/fga/local";

/** The tuple making `email` an Administrator. */
const administrator = (email: string): Tuple => ({
  user: userObject(email),
  relation: "administrator",
  object: platform,
});

/** A writer to the e2e store, which ignores a duplicate or a missing tuple. */
async function write(writes: Tuple[], deletes: Tuple[]) {
  const client = fgaWriteClient(localLinks("e2e").writer, { maxRetry: 3 });
  await client.write(
    { writes, deletes },
    {
      conflict: {
        onDuplicateWrites: ClientWriteRequestOnDuplicateWrites.Ignore,
        onMissingDeletes: ClientWriteRequestOnMissingDeletes.Ignore,
      },
    },
  );
}

/** Makes each of `emails` an Administrator, in the e2e store. */
export const grantAdministrator = (...emails: string[]) =>
  write(emails.map(administrator), []);

/** Makes none of `emails` an Administrator, in the e2e store. */
export const revokeAdministrator = (...emails: string[]) =>
  write([], emails.map(administrator));

/** Lets `email` use External agents, in the e2e store (ADR 0102). */
export const letUseExternalAgents = (email: string) =>
  write([externalAgentTuple(userObject(email))], []);

/**
 * Lets `email` use Files alone, in the e2e store, as Entities does a Payroll
 * provider member (ADR 0110).
 */
export const letUseFiles = (email: string) =>
  write(
    [
      {
        user: userObject(email),
        relation: "payroll_provider_member",
        object: "app:files",
      },
    ],
    [],
  );

/** Makes `email` a member of the Payroll provider `id`, in the e2e store. */
export const joinPayrollProvider = (id: string, email: string) =>
  write(
    [
      {
        user: userObject(email),
        relation: "member",
        object: `payroll_provider:${id}`,
      },
    ],
    [],
  );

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

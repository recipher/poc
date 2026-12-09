// FGA, which decides what a User may see and do (ADRs 0033, 0036, 0039):
// the `Fga` link, with the API URL, store id, model id and reader
// credentials an asker needs. Under `sst dev`, and so in Isolation, it's a
// store of the local OpenFGA, which needs no credentials. Deployed stages
// get none yet: `qa`'s and production's come with their Auth0 FGA stores.

import { localFga } from "./local-fga";

function declare() {
  if ($dev) {
    // From the keys file `npm run fga:dev` (`predev`) writes, having set the
    // local OpenFGA up. Stops `sst dev`, saying so, without it.
    return new sst.Linkable("Fga", {
      properties: localFga($cli.paths.root),
    });
  }
  return undefined;
}

const fga = declare();

/** The `Fga` link, for servers that ask FGA. None on a stage without FGA. */
export function fgaLinks() {
  return fga ? [fga] : [];
}

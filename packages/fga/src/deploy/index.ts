// `@poc/fga/deploy`: setting a stage's Auth0 FGA store up on every deploy,
// and making its Administrators by hand, as its `deploy` client (ADR 0039).

import type { FgaLink } from "../client.ts";

export { fgaLinkNames } from "../client.ts";
import { fixedTuples, modelDsl } from "../model.ts";
import { openFgaAdmin } from "../local/openfga.ts";
import { grantAdministrators, setUpModel } from "../local/stores.ts";

/**
 * The `FgaDeploy` link's properties: the stage's store, and the `deploy`
 * client's credentials. No App links it: only the deploy and the hand-run
 * scripts, through `sst shell`, use it.
 */
export type FgaDeployLink = Omit<FgaLink, "modelId">;

/**
 * Sets the store up, as every deploy of a stage with FGA does before
 * anything that links `Fga`: writes the model's DSL (`dsl`, by default
 * `model/model.fga`) only if its meaning changed, then the fixed tuples.
 * Gives the id of the model the store is now on, for the `Fga` links to
 * pin. Throws if FGA refuses, failing the deploy. SST's bundled config
 * can't find `model/model.fga` from here, so it passes the DSL in.
 */
export async function setUpFga(
  link: FgaDeployLink,
  dsl: string = modelDsl(),
): Promise<string> {
  return setUpModel(openFgaAdmin(link.apiUrl, link.credentials), link.storeId, {
    dsl,
    fixedTuples,
  });
}

/**
 * Makes each of `emails` an Administrator of the stage, idempotently, by
 * their lowercased email. Refuses them all if any has `#` or `:`.
 */
export async function grantFgaAdministrators(
  link: FgaDeployLink,
  emails: string[],
): Promise<void> {
  await grantAdministrators(
    openFgaAdmin(link.apiUrl, link.credentials),
    link.storeId,
    emails,
  );
}

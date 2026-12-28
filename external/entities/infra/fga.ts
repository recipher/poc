// `EntitiesFga`, where Entities asks FGA who may see it (ADR 0036): its own
// read-only `entities` client on the platform's store, never the
// platform's credentials. Linked to the site alone. And
// `EntitiesFgaWriter`, where it writes its members' tuples (ADR 0109): its
// own `entities-writer` client, which may only write and delete them.

import path from "node:path";

import { platformFgaParameters, platformFgaProperties } from "@poc/auth/infra";

import { deployedFgaLink, localFgaLink } from "./fga-link";

/**
 * `EntitiesFga`, in `@poc/fga`'s `FgaLink` shape. Under `sst dev`, and so
 * in Isolation, the local OpenFGA's `dev` store, from the platform's
 * `.fga-keys.json` at the repo root, two levels up. On a deployed stage,
 * the store id, API URL, issuer and model id the platform publishes under
 * `/poc/<stage>/platform/fga/…`, with the `FgaEntitiesClientId` and
 * `FgaEntitiesClientSecret` secrets: the `entities` client made by hand on
 * the stage's store (docs/development/fga.md, "A stage's FGA"). The deploy
 * fails when the platform hasn't published its FGA.
 */
export function entitiesFga() {
  return fgaLinkable("EntitiesFga", () => ({
    clientId: new sst.Secret("FgaEntitiesClientId").value,
    clientSecret: new sst.Secret("FgaEntitiesClientSecret").value,
  }));
}

/**
 * `EntitiesFgaWriter`, in the same shape and on the same store, with the
 * `FgaEntitiesWriterClientId` and `FgaEntitiesWriterClientSecret` secrets on
 * a deployed stage: the `entities-writer` client, made by hand beside the
 * other. Linked to what drains the tuple outbox: the site, the subscriber,
 * the daily job, the sweep and the migrator.
 */
export function entitiesFgaWriter() {
  return fgaLinkable("EntitiesFgaWriter", () => ({
    clientId: new sst.Secret("FgaEntitiesWriterClientId").value,
    clientSecret: new sst.Secret("FgaEntitiesWriterClientSecret").value,
  }));
}

/** The link `name`, its client's `credentials` read on a deployed stage only. */
function fgaLinkable(
  name: string,
  credentials: () => {
    clientId: $util.Output<string>;
    clientSecret: $util.Output<string>;
  },
) {
  if ($dev) {
    return new sst.Linkable(name, {
      properties: localFgaLink(path.resolve($cli.paths.root, "../..")),
    });
  }
  const stage = $app.stage;
  const published = aws.ssm.getParametersByPathOutput({
    path: path.posix.dirname(platformFgaParameters(stage).apiUrl),
    withDecryption: false,
  });
  const platform = published.apply(({ names, values }) => {
    try {
      return platformFgaProperties({
        stage,
        parameters: names.map((name, i) => ({ name, value: values[i] })),
      });
    } catch (error) {
      // Logged first, as `platformLinks()` does, so its message shows on
      // its own line, not only inside Pulumi's wrapped error.
      $util.log.error((error as Error).message);
      throw error;
    }
  });
  const { clientId, clientSecret } = credentials();
  return new sst.Linkable(name, {
    properties: $util
      .all([platform, clientId, clientSecret])
      .apply(([platform, clientId, clientSecret]) =>
        deployedFgaLink({ platform, clientId, clientSecret }),
      ),
  });
}

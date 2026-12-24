// `HolidaysFga`, where Holidays asks FGA who may see it (ADR 0036): its own
// read-only `holidays` client on the platform's store, never the
// platform's credentials. Linked to the site alone.

import path from "node:path";

import { platformFgaParameters, platformFgaProperties } from "@poc/auth/infra";

import { deployedFgaLink, localFgaLink } from "./fga-link";

/**
 * `HolidaysFga`, in `@poc/fga`'s `FgaLink` shape. Under `sst dev`, and so
 * in Isolation, the local OpenFGA's `dev` store, from the platform's
 * `.fga-keys.json` at the repo root, two levels up. On a deployed stage,
 * the store id, API URL, issuer and model id the platform publishes under
 * `/poc/<stage>/platform/fga/…`, with the `FgaHolidaysClientId` and
 * `FgaHolidaysClientSecret` secrets: the `holidays` client made by hand on
 * the stage's store (docs/development/fga.md, "A stage's FGA"). The deploy
 * fails when the platform hasn't published its FGA.
 */
export function holidaysFga() {
  if ($dev) {
    return new sst.Linkable("HolidaysFga", {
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
  const clientId = new sst.Secret("FgaHolidaysClientId").value;
  const clientSecret = new sst.Secret("FgaHolidaysClientSecret").value;
  return new sst.Linkable("HolidaysFga", {
    properties: $util
      .all([platform, clientId, clientSecret])
      .apply(([platform, clientId, clientSecret]) =>
        deployedFgaLink({ platform, clientId, clientSecret }),
      ),
  });
}

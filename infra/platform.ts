// What the platform publishes for External Apps (ADRs 0024, 0025, 0026 and
// 0028) under `/poc/<stage>/platform/…`: on every stage, its Bus's name and
// ARN, which `platformBus()` reads; on the stages with sign-in (`qa` and
// `sst dev`), its shared links' values, which `platformLinks()` rebuilds the
// links from, the credential's public keys (ADR 0091) and what the MCP
// gateway's (ADR 0101) and Home's (ADR 0107) are checked by among them, and
// the Contract floor; and
// on deployed stages, its private
// network under `/poc/<stage>/platform/network/…`, which `platformNetwork()`
// reads; and on stages with Auth0 FGA, its store under
// `/poc/<stage>/platform/fga/…`. The names, and the links' shape, come from
// `@poc/auth/infra`. With the shared links go the server-side Nudge links,
// which an External App whose pages hear Nudges rebuilds (ADR 0068).

import {
  appsParameterPath,
  checkContractFloor,
  platformBusParameterValues,
  platformFgaParameters,
  platformNetworkParameters,
  platformParameterPath,
  platformParameters,
  platformParameterValues,
  publishedContractLevels,
} from "@poc/auth/infra";

import { sharedLinkProperties } from "./auth";
import { bus } from "./bus";
import { fgaPublished } from "./fga";
import { nudgeServerLinkProperties } from "./realtime";
import { sharedNetwork } from "./vpc";

/**
 * The Contract floor (ADR 0024): the oldest Contract level the live Shell
 * still serves. Raise it only in the contract step of a breaking change. The
 * deploy refuses to raise it above any External App's published level on
 * the stage.
 */
const contractFloor = 2;

function publish() {
  const shared = sharedLinkProperties();
  if (!shared) return;
  const names = platformParameters($app.stage);

  for (const { id, ...parameter } of platformParameterValues($app.stage, {
    ...shared,
    ...nudgeServerLinkProperties,
  })) {
    new aws.ssm.Parameter(`Platform${id}`, parameter);
  }

  // The floor guard: the floor published last, and every External App's
  // level on this stage, read before the new floor is written. A missing
  // parameter adds no constraint, so neither read fails on an empty path.
  const current = aws.ssm.getParametersByPathOutput({
    path: platformParameterPath($app.stage),
    recursive: false,
    withDecryption: false,
  });
  const apps = aws.ssm.getParametersByPathOutput({
    path: appsParameterPath($app.stage),
    recursive: true,
    withDecryption: false,
  });
  const floor = $resolve([current, apps]).apply(([current, apps]) => {
    const published = current.values[current.names.indexOf(names.contract)];
    checkContractFloor({
      floor: contractFloor,
      current: published === undefined ? undefined : Number(published),
      levels: publishedContractLevels(
        $app.stage,
        apps.names.map((name, i) => ({ name, value: apps.values[i] })),
      ),
    });
    return String(contractFloor);
  });
  new aws.ssm.Parameter("PlatformContractFloor", {
    name: names.contract,
    type: "String",
    value: floor,
  });
}

/**
 * The private network, on deployed stages, for an External App's own cluster
 * and servers (ADR 0026). None under `sst dev`, where databases are local.
 */
function publishNetwork() {
  if (!sharedNetwork) return;
  const names = platformNetworkParameters($app.stage);
  new aws.ssm.Parameter("PlatformNetworkVpcId", {
    name: names.vpcId,
    type: "String",
    value: sharedNetwork.vpcId,
  });
  new aws.ssm.Parameter("PlatformNetworkPrivateSubnetIds", {
    name: names.privateSubnetIds,
    type: "StringList",
    value: $util
      .all(sharedNetwork.privateSubnetIds)
      .apply((ids) => ids.join(",")),
  });
  new aws.ssm.Parameter("PlatformNetworkNatSecurityGroupId", {
    name: names.natSecurityGroupId,
    type: "String",
    value: sharedNetwork.natSecurityGroupId,
  });
}

/** The Bus, which an External App announces on (ADR 0028), on every stage. */
function publishBus() {
  for (const { id, ...parameter } of platformBusParameterValues($app.stage, {
    name: bus.name,
    arn: bus.arn,
  })) {
    new aws.ssm.Parameter(`Platform${id}`, parameter);
  }
}

/**
 * The stage's Auth0 FGA store (ADR 0039), on stages with one, for an
 * External App to ask FGA itself with its own client: the API URL, the
 * issuer, the store id and the model id this deploy pinned.
 */
function publishFga() {
  if (!fgaPublished) return;
  const names = platformFgaParameters($app.stage);
  for (const [property, value] of Object.entries(fgaPublished)) {
    const key = property as keyof typeof names;
    new aws.ssm.Parameter(`PlatformFga${key[0].toUpperCase()}${key.slice(1)}`, {
      name: names[key],
      type: "String",
      value,
    });
  }
}

publishBus();
publish();
publishNetwork();
publishFga();

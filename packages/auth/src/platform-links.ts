// `platformLinks()`, `platformNetwork()`, `platformBus()`,
// `platformBusArn()` and `platformMaintenance()`, for an External App's
// `sst.config.ts` (ADRs 0025, 0026, 0028, 0043 and 0048): the thin wrappers around `./infra` that read and
// write SSM through SST's globals (`aws`, `sst`), as the config sees them. So
// they aren't in this package's own typecheck, but the root one, beside
// `sst.config.ts`, and they're untested: what they decide is `./infra`'s, and
// tested there.

import { contract } from "@poc/frame/contract";

import {
  appContractParameter,
  busPublishActions,
  maintenanceParameter,
  maintenanceParameterArn,
  maintenanceReadActions,
  platformBusProperties,
  type PlatformLinkName,
  platformLinkGrants,
  platformLinkProperties,
  platformNetworkProperties,
  platformParameterPath,
  platformParameters,
} from "./infra";

/**
 * The platform's links on `stage`, rebuilt for the External App `slug` from
 * what the platform publishes under `/poc/<stage>/platform/…`: `Auth0`,
 * `SignOutRecord`, `Credential` (the public keys an App checks a credential
 * by, ADR 0091), `GatewayCredential` (what it checks the MCP gateway's by,
 * ADR 0101) and `HomeCredential` (Home's, ADR 0107), each property of either
 * empty where the platform publishes none, and off
 * `qa` `ImpersonationRecord` and `ImpersonationLookup`, named and shaped as the platform's, so `@poc/auth`
 * reads them unchanged. The records grant only `dynamodb:GetItem`. With
 * `nudges`, for an App whose pages hear Nudges, also `Realtime`, `Nudges`
 * and `NudgesSecret`, the server-side Nudge links its token route reads,
 * granting nothing: never `iot:Publish` (ADR 0068). Link them all to the
 * App's site.
 *
 * The deploy fails when the platform's stage hasn't published its values, or
 * when the vendored Contract level is below its Contract floor (ADR 0024).
 * Otherwise it publishes that level at `/poc/<stage>/apps/<slug>/contract`,
 * as a resource of the External App's stage, so removing the stage removes it.
 */
export function platformLinks({
  stage,
  slug,
  nudges = false,
}: {
  stage: string;
  slug: string;
  nudges?: boolean;
}): sst.Linkable<Record<string, unknown>>[] {
  const names = platformParameters(stage);
  const published = aws.ssm.getParametersByPathOutput({
    path: platformParameterPath(stage),
    recursive: true,
    withDecryption: true,
  });
  const properties = published.apply(({ names, values }) => {
    try {
      return platformLinkProperties({
        stage,
        level: contract,
        parameters: names.map((name, i) => ({ name, value: values[i] })),
        nudges,
      });
    } catch (error) {
      // Thrown inside `apply`, the error reaches the CLI wrapped in Pulumi's
      // text and a stack trace: logged first, its message shows on its own.
      $util.log.error((error as Error).message);
      throw error;
    }
  });

  new aws.ssm.Parameter("ContractLevel", {
    name: appContractParameter(stage, slug),
    type: "String",
    // Written only once the checks above pass.
    value: properties.apply(() => String(contract)),
  });

  return Object.entries(platformLinkGrants(stage, { nudges })).map(
    ([key, actions]) => {
      const name = key as PlatformLinkName;
      const link = properties.apply((all) => all[name]!);
      // The keys are known before the values resolve: they're the parameters'.
      const shape = Object.fromEntries(
        Object.keys(names[name]).map((property) => [
          property,
          link.apply((values) => values[property]),
        ]),
      );
      const grant =
        actions.length > 0
          ? [
              sst.aws.permission({
                actions,
                resources: [
                  aws.dynamodb.getTableOutput({ name: shape.name }).arn,
                ],
              }),
            ]
          : [];
      return new sst.Linkable(name, { properties: shape, include: grant });
    },
  );
}

/**
 * The platform's private network on its deployed `stage` (ADR 0026), read
 * from what it publishes under `/poc/<stage>/platform/network/…`: the VPC id,
 * the two private subnet ids and the NAT instance's security group id. An
 * External App puts its own cluster and servers in those subnets behind a
 * security group of its own, in `vpcId`, letting in Postgres from itself and
 * from `natSecurityGroupId`. It never joins the platform's own group.
 *
 * Call it only on deployed stages: under `sst dev` nothing is published, as
 * databases are local. The deploy fails when the platform's stage hasn't
 * been deployed.
 */
export function platformNetwork({ stage }: { stage: string }) {
  const published = aws.ssm.getParametersByPathOutput({
    path: `${platformParameterPath(stage)}/network`,
    recursive: false,
    withDecryption: false,
  });
  const network = published.apply(({ names, values }) => {
    try {
      return platformNetworkProperties({
        stage,
        parameters: names.map((name, i) => ({ name, value: values[i] })),
      });
    } catch (error) {
      // Logged first, as in `platformLinks()`.
      $util.log.error((error as Error).message);
      throw error;
    }
  });
  return {
    vpcId: network.vpcId,
    privateSubnetIds: network.privateSubnetIds,
    natSecurityGroupId: network.natSecurityGroupId,
  };
}

/**
 * The platform's Bus on `stage`, rebuilt from what the platform publishes
 * under `/poc/<stage>/platform/bus/…` (ADR 0028) as a link named `Bus`, with
 * the platform's own Bus link's `name` and `arn`, so `@poc/events`'
 * `eventBridgePublisher(() => Resource.Bus.name)` reads it unchanged. It
 * grants only `events:PutEvents` on that Bus: link it to what announces, and
 * nothing else.
 *
 * The deploy fails when the platform's stage hasn't published its Bus.
 */
export function platformBus({
  stage,
}: {
  stage: string;
}): sst.Linkable<{ name: $util.Output<string>; arn: $util.Output<string> }> {
  const bus = publishedBus(stage);
  const arn = bus.apply(({ arn }) => arn);
  return new sst.Linkable("Bus", {
    properties: { name: bus.apply(({ name }) => name), arn },
    include: [
      sst.aws.permission({ actions: busPublishActions, resources: [arn] }),
    ],
  });
}

/**
 * The platform's Bus's ARN on `stage`, from what the platform publishes
 * under `/poc/<stage>/platform/bus/…`, for an External App to subscribe to
 * it with `sst.aws.Bus.subscribe(name, arn, …)`, a rule in its own SST app
 * (ADR 0043). It grants nothing: subscribing never confers the right to
 * announce, which only `platformBus()` grants.
 *
 * The deploy fails when the platform's stage hasn't published its Bus.
 */
export function platformBusArn({
  stage,
}: {
  stage: string;
}): $util.Output<string> {
  return publishedBus(stage).apply(({ arn }) => arn);
}

/**
 * What an External App's server and Lambdas need to read the platform's
 * Maintenance switch on `stage` (ADR 0048), as the platform's
 * `maintenanceServer`: the parameter's name, as `POC_MAINTENANCE_PARAMETER`,
 * and `ssm:GetParameter` on it alone. Spread `environment` into each one's
 * environment and `permissions` into its permissions.
 *
 * It grants by the parameter's ARN without reading it, so a deploy never
 * depends on the switch's value. Until the platform's stage has the
 * parameter, the reader finds none, and nothing is under Maintenance.
 */
export function platformMaintenance({ stage }: { stage: string }) {
  const { accountId } = aws.getCallerIdentityOutput({});
  const { region } = aws.getRegionOutput({});
  return {
    environment: { POC_MAINTENANCE_PARAMETER: maintenanceParameter(stage) },
    permissions: [
      {
        actions: maintenanceReadActions,
        resources: [
          $resolve([accountId, region]).apply(([account, region]) =>
            maintenanceParameterArn({ stage, region, account }),
          ),
        ],
      },
    ],
  };
}

/** The platform's Bus's name and ARN on `stage`, as it publishes them. */
function publishedBus(stage: string) {
  const published = aws.ssm.getParametersByPathOutput({
    path: platformParameterPath(stage),
    recursive: true,
  });
  return published.apply(({ names, values }) => {
    try {
      return platformBusProperties({
        stage,
        parameters: names.map((name, i) => ({ name, value: values[i] })),
      });
    } catch (error) {
      $util.log.error((error as Error).message);
      throw error;
    }
  });
}

// `platformLinks()` and `platformBus()`, for an External App's `sst.config.ts`
// (ADRs 0025 and 0028): the thin wrappers around `./infra` that read and
// write SSM through SST's globals (`aws`, `sst`), as the config sees them. So
// they aren't in this package's own typecheck, but the root one, beside
// `sst.config.ts`, and they're untested: what they decide is `./infra`'s, and
// tested there.

import { contract } from "@poc/frame/contract";

import {
  appContractParameter,
  busPublishActions,
  platformBusProperties,
  type PlatformLinkName,
  platformLinkGrants,
  platformLinkProperties,
  platformParameterPath,
  platformParameters,
} from "./infra";

/**
 * The platform's links on `stage`, rebuilt for the External App `slug` from
 * what the platform publishes under `/poc/<stage>/platform/…`: `Auth0`,
 * `SignOutRecord`, and off `qa` `ImpersonationRecord` and
 * `ImpersonationLookup`, named and shaped as the platform's, so `@poc/auth`
 * reads them unchanged. The records grant only `dynamodb:GetItem`. Link them
 * all to the App's site.
 *
 * The deploy fails when the platform's stage hasn't published its values, or
 * when the vendored Contract level is below its Contract floor (ADR 0024).
 * Otherwise it publishes that level at `/poc/<stage>/apps/<slug>/contract`,
 * as a resource of the External App's stage, so removing the stage removes it.
 */
export function platformLinks({
  stage,
  slug,
}: {
  stage: string;
  slug: string;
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

  return Object.entries(platformLinkGrants(stage)).map(([key, actions]) => {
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
  });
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
  const published = aws.ssm.getParametersByPathOutput({
    path: platformParameterPath(stage),
    recursive: true,
  });
  const bus = published.apply(({ names, values }) => {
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
  const arn = bus.apply(({ arn }) => arn);
  return new sst.Linkable("Bus", {
    properties: { name: bus.apply(({ name }) => name), arn },
    include: [
      sst.aws.permission({ actions: busPublishActions, resources: [arn] }),
    ],
  });
}

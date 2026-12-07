// What the platform publishes for External Apps (ADRs 0024 and 0025), on the
// stages with sign-in (`qa` and `sst dev`): its shared links' values under
// `/poc/<stage>/platform/…`, which `platformLinks()` rebuilds the links from,
// and the Contract floor. The names come from `@poc/auth/infra`.

import {
  appsParameterPath,
  checkContractFloor,
  platformParameters,
  publishedContractLevels,
} from "@poc/auth/infra";

import { sharedLinkProperties } from "./auth";

/**
 * The Contract floor (ADR 0024): the oldest Contract level the live Shell
 * still serves. Raise it only in the contract step of a breaking change. The
 * deploy refuses to raise it above any External App's published level on
 * the stage.
 */
const contractFloor = 1;

function publish() {
  const shared = sharedLinkProperties();
  if (!shared) return;
  const names = platformParameters($app.stage);

  const parameter = (
    resource: string,
    name: string,
    value: $util.Input<string>,
    type = "String",
  ) => new aws.ssm.Parameter(resource, { name, type, value });

  parameter("PlatformAuth0Domain", names.Auth0.domain, shared.Auth0.domain);
  parameter(
    "PlatformAuth0ShellClientId",
    names.Auth0.shellClientId,
    shared.Auth0.shellClientId,
  );
  parameter(
    "PlatformSignOutRecordName",
    names.SignOutRecord.name,
    shared.SignOutRecord.name,
  );

  if (shared.impersonation) {
    const { ImpersonationRecord, ImpersonationLookup } = shared.impersonation;
    parameter(
      "PlatformImpersonationRecordName",
      names.ImpersonationRecord.name,
      ImpersonationRecord.name,
    );
    parameter(
      "PlatformImpersonationLookupDomain",
      names.ImpersonationLookup.domain,
      ImpersonationLookup.domain,
    );
    parameter(
      "PlatformImpersonationLookupClientId",
      names.ImpersonationLookup.clientId,
      ImpersonationLookup.clientId,
    );
    parameter(
      "PlatformImpersonationLookupClientSecret",
      names.ImpersonationLookup.clientSecret,
      ImpersonationLookup.clientSecret,
      "SecureString",
    );
  }

  // The floor guard: the floor published last, and every External App's
  // level on this stage, read before the new floor is written. A missing
  // parameter adds no constraint, so neither read fails on an empty path.
  const current = aws.ssm.getParametersByPathOutput({
    path: `/poc/${$app.stage}/platform`,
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
  parameter("PlatformContractFloor", names.contract, floor);
}

publish();

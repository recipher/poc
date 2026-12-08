// What the platform publishes for External Apps (ADRs 0024, 0025 and 0028)
// under `/poc/<stage>/platform/…`: on every stage, its Bus's name and ARN,
// which `platformBus()` reads; and on the stages with sign-in (`qa` and
// `sst dev`), its shared links' values, which `platformLinks()` rebuilds the
// links from, and the Contract floor. The names, and the links' shape, come
// from `@poc/auth/infra`.

import {
  appsParameterPath,
  checkContractFloor,
  platformBusParameterValues,
  platformParameterPath,
  platformParameters,
  platformParameterValues,
  publishedContractLevels,
} from "@poc/auth/infra";

import { sharedLinkProperties } from "./auth";
import { bus } from "./bus";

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

  for (const { id, ...parameter } of platformParameterValues(
    $app.stage,
    shared,
  )) {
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

/** The Bus, which an External App announces on (ADR 0028), on every stage. */
function publishBus() {
  for (const { id, ...parameter } of platformBusParameterValues($app.stage, {
    name: bus.name,
    arn: bus.arn,
  })) {
    new aws.ssm.Parameter(`Platform${id}`, parameter);
  }
}

publishBus();
publish();

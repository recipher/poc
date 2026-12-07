// Infra helpers for the platform's SST app and each External App's: which
// package may do what with the sign-out and Impersonation records (#225), and
// `POC_IMPERSONATE` for a package's environment (ADR 0015). Free of SST's
// globals, so an External App can use it, and its test can import it.

import fs from "node:fs";
import path from "node:path";
import util from "node:util";

/** The DynamoDB records keyed by Auth0's `sid` that every package reads. */
export type RecordName = "SignOutRecord" | "ImpersonationRecord";

/** What every package may do with each record: check a `sid`. */
export const readActions = ["dynamodb:GetItem"];

/**
 * The DynamoDB actions a package, named by its slug, may take on each record.
 * Every package reads both, on every request. Only the Shell changes them: it
 * records sign-outs (ADR 0005), and starts and ends Impersonations (ADR 0015).
 * Every App, Platform or External, only reads them.
 *
 * An Isolated App signs itself out and starts Impersonations too (ADRs 0006
 * and 0015), but only on a dev server, which runs with the developer's own
 * AWS credentials, so no deployed grant applies to it. Granting an App writes
 * would only let it change records the Shell owns.
 */
export function recordActions(name: string): Record<RecordName, string[]> {
  if (name !== "shell") {
    return { SignOutRecord: readActions, ImpersonationRecord: readActions };
  }
  return {
    SignOutRecord: [...readActions, "dynamodb:PutItem"],
    ImpersonationRecord: [
      ...readActions,
      "dynamodb:PutItem",
      "dynamodb:DeleteItem",
    ],
  };
}

/** The actions a package may take on a record beyond reading it. */
export function writeActions(name: string, record: RecordName) {
  return recordActions(name)[record].filter(
    (action) => !readActions.includes(action),
  );
}

/**
 * `POC_IMPERSONATE`, the Users an Administrator may impersonate (ADR 0015),
 * for a package's environment, under `sst dev` only: pass `dev: $dev`
 * (`$cli.command` isn't "dev" there). Each package honours it only on a dev
 * server. From the developer's own environment, else the `.env` in `root`
 * (pass `$cli.paths.root`): `sst dev` doesn't load `.env` into the config's
 * environment, though `sst shell` (each App's `dev:isolated`) does.
 */
export function impersonationEnvironment({
  dev,
  root,
}: {
  dev: boolean;
  root: string;
}): { POC_IMPERSONATE?: string } {
  const emails = dev
    ? (process.env.POC_IMPERSONATE ?? dotEnv(root).POC_IMPERSONATE)
    : undefined;
  return emails ? { POC_IMPERSONATE: emails } : {};
}

function dotEnv(root: string): Record<string, string | undefined> {
  const file = path.join(root, ".env");
  return fs.existsSync(file)
    ? util.parseEnv(fs.readFileSync(file, "utf8"))
    : {};
}

/**
 * The SSM parameters the platform publishes once per stage, under
 * `/poc/<stage>/platform/…`, for every External App to rebuild its links from
 * (ADR 0025). Shaped as the links they rebuild: `Auth0`, `SignOutRecord`, and
 * off `qa` only `ImpersonationRecord` and `ImpersonationLookup`, whose
 * `clientSecret` is a `SecureString`. `contract` is the Contract floor (ADR
 * 0024). The names are part of the Shell–App contract: rename one by expand
 * and contract.
 */
export function platformParameters(stage: string) {
  const platform = `/poc/${stage}/platform`;
  return {
    Auth0: {
      domain: `${platform}/auth0/domain`,
      shellClientId: `${platform}/auth0/shell-client-id`,
    },
    SignOutRecord: { name: `${platform}/sign-out-record/name` },
    ImpersonationRecord: { name: `${platform}/impersonation-record/name` },
    ImpersonationLookup: {
      domain: `${platform}/impersonation-lookup/domain`,
      clientId: `${platform}/impersonation-lookup/client-id`,
      clientSecret: `${platform}/impersonation-lookup/client-secret`,
    },
    contract: `${platform}/contract`,
  };
}

/** Where External Apps publish their Contract levels on a stage. */
export function appsParameterPath(stage: string) {
  return `/poc/${stage}/apps`;
}

/**
 * The External App's published Contract level on a stage (ADR 0024), owned by
 * its stage, so removing that stage removes it.
 */
export function appContractParameter(stage: string, slug: string) {
  return `${appsParameterPath(stage)}/${slug}/contract`;
}

/**
 * Each External App's published Contract level on `stage`, by slug, from the
 * parameters read under `appsParameterPath(stage)`. Others are ignored.
 */
export function publishedContractLevels(
  stage: string,
  parameters: { name: string; value: string }[],
): Record<string, number> {
  return Object.fromEntries(
    parameters.flatMap(({ name, value }) => {
      const slug = slugOf(stage, name);
      return slug ? [[slug, Number(value)]] : [];
    }),
  );
}

function slugOf(stage: string, name: string) {
  const prefix = `${appsParameterPath(stage)}/`;
  if (!name.startsWith(prefix)) return undefined;
  const slug = name.slice(prefix.length, -"/contract".length);
  return appContractParameter(stage, slug) === name && !slug.includes("/")
    ? slug
    : undefined;
}

/**
 * The floor guard (ADR 0024): throws unless the platform may publish `floor`
 * as the Contract floor, given the floor it published last (`current`, if
 * any) and each External App's published Contract level on the stage, by
 * slug. Keeping or lowering the floor is always allowed. Raising it is allowed
 * only up to the lowest published level: an External App with no published
 * level isn't deployed on the stage, so adds no constraint.
 */
export function checkContractFloor({
  floor,
  current,
  levels,
}: {
  floor: number;
  current?: number;
  levels: Record<string, number>;
}) {
  if (current !== undefined && floor <= current) return;
  const behind = Object.entries(levels)
    .filter(([, level]) => level < floor)
    .map(([slug, level]) => `${slug} is at ${level}`);
  if (behind.length > 0) {
    throw new Error(
      `can't raise the Contract floor to ${floor}: ${behind.join(", ")}. Re-vendor and deploy ${behind.length > 1 ? "them" : "it"} first`,
    );
  }
}

/**
 * The Contract check (ADR 0024), at an External App's deploy: throws unless
 * its vendored Contract level (`contract`, from `@poc/frame/contract`) is at
 * or above the platform's Contract floor on the stage.
 */
export function checkContract({
  level,
  floor,
}: {
  level: number;
  floor: number;
}) {
  if (level < floor) {
    throw new Error(
      `the vendored Contract level ${level} is below the platform's Contract floor ${floor}: re-vendor \`@poc/*\``,
    );
  }
}

/** The platform's links an External App rebuilds (ADR 0025). */
export type PlatformLinkName = "Auth0" | RecordName | "ImpersonationLookup";

/**
 * The properties of the platform's links, rebuilt for an External App's deploy
 * on `stage` from the parameters read under `/poc/<stage>/platform/…`, in the
 * shapes the platform's own links have, so `@poc/auth` reads them unchanged.
 */
export function platformLinkProperties({
  stage,
  level,
  parameters,
}: {
  stage: string;
  level: number;
  parameters: { name: string; value: string }[];
}): Partial<Record<PlatformLinkName, Record<string, string>>> {
  const names = platformParameters(stage);
  const values = new Map(parameters.map(({ name, value }) => [name, value]));
  const read = (name: string) => {
    const value = values.get(name);
    if (value === undefined) {
      throw new Error(
        `no platform stage \`${stage}\`: run the platform's \`sst dev\` on \`${stage}\` first`,
      );
    }
    return value;
  };
  checkContract({ level, floor: Number(read(names.contract)) });
  const shared = {
    Auth0: {
      domain: read(names.Auth0.domain),
      shellClientId: read(names.Auth0.shellClientId),
    },
    SignOutRecord: { name: read(names.SignOutRecord.name) },
  };
  if (!impersonates(stage)) return shared;
  return {
    ...shared,
    ImpersonationRecord: { name: read(names.ImpersonationRecord.name) },
    ImpersonationLookup: {
      domain: read(names.ImpersonationLookup.domain),
      clientId: read(names.ImpersonationLookup.clientId),
      clientSecret: read(names.ImpersonationLookup.clientSecret),
    },
  };
}

/**
 * The platform's links an External App rebuilds on `stage`, by name, each
 * with the DynamoDB actions it grants on its record's table: only reads
 * (`readActions`), since only the Shell changes the records. `Auth0` and
 * `ImpersonationLookup` grant nothing. `ImpersonationRecord` and
 * `ImpersonationLookup` are off `qa` only, as the platform's are.
 */
export function platformLinkGrants(
  stage: string,
): Partial<Record<PlatformLinkName, string[]>> {
  const shared = { Auth0: [], SignOutRecord: readActions };
  if (!impersonates(stage)) return shared;
  return {
    ...shared,
    ImpersonationRecord: readActions,
    ImpersonationLookup: [],
  };
}

/**
 * Whether the platform has Impersonation on `stage` (ADR 0015): on every
 * stage sharing the dev tenant, so every one but `qa`.
 */
function impersonates(stage: string) {
  return stage !== "qa";
}

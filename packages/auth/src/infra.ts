// eslint-disable-next-line poc/cite-the-adr -- #225 holds the read/write split's reasons, recorded nowhere else.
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
 * The one exception is Settings, which records the sign-out that ends a
 * User's Session once they confirm an Email change (ADR 0031), since the
 * Session's claims carry the old email. Every other App, Platform or
 * External, only reads them.
 *
 * An Isolated App signs itself out and starts Impersonations too (ADRs 0006
 * and 0015), but only on a dev server, which runs with the developer's own
 * AWS credentials, so no deployed grant applies to it. Granting an App writes
 * would only let it change records the Shell owns.
 */
export function recordActions(name: string): Record<RecordName, string[]> {
  if (name === "settings") {
    return {
      SignOutRecord: [...readActions, "dynamodb:PutItem"],
      ImpersonationRecord: readActions,
    };
  }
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
 * The properties of each of the platform's links an External App rebuilds
 * (ADR 0025), in the shapes the platform's own links have, so `@poc/auth`
 * reads them unchanged. The one place their shape is written: the parameter
 * names, what the platform publishes and what an External App reads back
 * all follow it. A property named `secret`, or whose name ends in `Secret`,
 * is published as a `SecureString`. `Realtime`, `Nudges` and `NudgesSecret`
 * are the server-side Nudge links, which an App whose pages hear Nudges
 * rebuilds to hand them tokens (ADR 0068). `Credential` is the public
 * halves of the key the Shell signs credentials with (ADR 0091), a JSON
 * list of SPKI PEMs in one parameter: the private half is never published.
 * `GatewayCredential` is what an App checks the MCP gateway's credential by
 * (ADR 0101): the public halves of the gateway's own key, in the same form,
 * and the Auth0 API and client its token must be for and from.
 * `HomeCredential` is what an App checks Home's credential by (ADR 0107): the
 * public halves of Home's own key, and Home's Auth0 client.
 */
const platformLinkShapes = {
  Auth0: ["domain", "shellClientId"],
  SignOutRecord: ["name"],
  ImpersonationRecord: ["name"],
  ImpersonationLookup: ["domain", "clientId", "clientSecret"],
  Realtime: ["endpoint", "authorizer"],
  Nudges: ["topicPrefix"],
  NudgesSecret: ["secret"],
  Credential: ["publicKeys"],
  GatewayCredential: ["publicKeys", "audience", "clientId"],
  HomeCredential: ["publicKeys", "clientId"],
} as const satisfies Record<PlatformLinkName, readonly string[]>;

type PlatformLinkShapes = typeof platformLinkShapes;

/** Where the platform publishes for External Apps on a stage (ADR 0025). */
export function platformParameterPath(stage: string) {
  return `/poc/${stage}/platform`;
}

/**
 * The Maintenance switch's SSM parameter on a stage (ADR 0048), which the
 * platform creates on every stage and only `npm run maintenance` writes.
 * Every package's server reads it, named by `POC_MAINTENANCE_PARAMETER`. The
 * name is part of the Shell–App contract: rename it by expand and contract.
 */
export function maintenanceParameter(stage: string) {
  return `${platformParameterPath(stage)}/maintenance`;
}

/** What every package's server may do with the switch: read it. */
export const maintenanceReadActions = ["ssm:GetParameter"];

/**
 * The tags on each buffered subscriber's event source mapping, the
 * platform's and each External App's, by which `npm run maintenance` finds
 * it on a stage (ADR 0048): the stage, and the subscriber's resource name,
 * as in the platform's `infra/writers.ts`. Part of the Shell–App contract:
 * rename one by expand and contract.
 */
export const mappingTags = {
  stage: "poc:stage",
  subscriber: "poc:subscriber",
} as const;

/**
 * The ARN of the Maintenance switch on `stage`, in `region` of `account`,
 * for an External App's grant to read it (ADR 0048). A parameter's ARN
 * drops its name's leading `/`.
 */
export function maintenanceParameterArn({
  stage,
  region,
  account,
}: {
  stage: string;
  region: string;
  account: string;
}) {
  return `arn:aws:ssm:${region}:${account}:parameter${maintenanceParameter(stage)}`;
}

/**
 * The SSM parameters the platform publishes once per stage, under
 * `platformParameterPath(stage)`, for every External App to rebuild its links
 * from (ADR 0025). Shaped as the links they rebuild: `Auth0`,
 * `SignOutRecord`, and off `qa` only `ImpersonationRecord` and
 * `ImpersonationLookup`, the server-side Nudge links (ADR 0068), and
 * `Credential`, the credential's public keys (ADR 0091), `HomeCredential`,
 * what Home's is checked by (ADR 0107), and on stages with the MCP gateway
 * `GatewayCredential` (ADR 0101), each property's name
 * kebab-cased under its link's.
 * `contract` is the Contract floor (ADR 0024). The names are part of the
 * Shell–App contract: rename one by expand and contract.
 */
export function platformParameters(stage: string): {
  [L in PlatformLinkName]: Record<PlatformLinkShapes[L][number], string>;
} & { contract: string } {
  const platform = platformParameterPath(stage);
  const links = Object.fromEntries(
    Object.entries(platformLinkShapes).map(([link, properties]) => [
      link,
      Object.fromEntries(
        properties.map((property) => [
          property,
          `${platform}/${kebabCase(link)}/${kebabCase(property)}`,
        ]),
      ),
    ]),
  );
  return { ...links, contract: `${platform}/contract` } as ReturnType<
    typeof platformParameters
  >;
}

function kebabCase(name: string) {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

/**
 * The parameters the platform's deploy writes on `stage`, from its shared
 * links' properties (`links`, by link name, lacking those the stage doesn't
 * have): each with an `id` for its resource (`<Link><Property>`), its name,
 * its type and its value. Throws when a link lacks a property, so a link
 * that drifts from the shape fails the platform's deploy, not an External
 * App's.
 */
export function platformParameterValues<T>(
  stage: string,
  links: Partial<Record<PlatformLinkName, Record<string, T>>>,
): { id: string; name: string; type: "String" | "SecureString"; value: T }[] {
  const names = platformParameters(stage);
  return platformLinkNames.flatMap((link) => {
    const values = links[link];
    if (!values) return [];
    return Object.entries<string>(names[link]).map(([property, name]) => {
      if (!(property in values)) {
        throw new Error(
          `the \`${link}\` link has no \`${property}\` to publish`,
        );
      }
      return {
        id: `${link}${property[0].toUpperCase()}${property.slice(1)}`,
        name,
        type: /(^s|S)ecret$/.test(property) ? "SecureString" : "String",
        value: values[property],
      };
    });
  });
}

/**
 * The SSM parameters the platform publishes on every stage with a Bus (every
 * stage, personal ones included), under `platformParameterPath(stage)`: its
 * Bus's name and ARN, for an External App to announce on (ADR 0028). The
 * names are part of the Shell–App contract: rename one by expand and
 * contract.
 */
export function platformBusParameters(stage: string): {
  name: string;
  arn: string;
} {
  const bus = `${platformParameterPath(stage)}/bus`;
  return { name: `${bus}/name`, arn: `${bus}/arn` };
}

/**
 * The parameters the platform's deploy writes for its Bus on `stage`, from
 * the Bus's `name` and `arn`: each with an `id` for its resource
 * (`Bus<Property>`), its name, its type and its value.
 */
export function platformBusParameterValues<T>(
  stage: string,
  bus: { name: T; arn: T },
): { id: string; name: string; type: "String"; value: T }[] {
  const names = platformBusParameters(stage);
  return [
    { id: "BusName", name: names.name, type: "String", value: bus.name },
    { id: "BusArn", name: names.arn, type: "String", value: bus.arn },
  ];
}

/**
 * The platform's Bus's name and ARN, read back by an External App's deploy
 * on `stage` from the parameters read under `platformParameterPath(stage)`.
 * Throws when the platform hasn't published them there.
 */
export function platformBusProperties({
  stage,
  parameters,
}: {
  stage: string;
  parameters: { name: string; value: string }[];
}): { name: string; arn: string } {
  const names = platformBusParameters(stage);
  const values = new Map(parameters.map(({ name, value }) => [name, value]));
  const name = values.get(names.name);
  const arn = values.get(names.arn);
  if (name === undefined || arn === undefined) throw noPlatformStage(stage);
  return { name, arn };
}

/**
 * What an External App grants on the platform's Bus, and only to what
 * announces (ADR 0028): putting Events on it.
 */
export const busPublishActions = ["events:PutEvents"];

function noPlatformStage(stage: string) {
  return new Error(
    `no platform stage \`${stage}\`: run the platform's \`sst dev\` on \`${stage}\` first`,
  );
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

/** The platform's private network, as an External App reads it (ADR 0026). */
export type PlatformNetwork = {
  vpcId: string;
  privateSubnetIds: string[];
  natSecurityGroupId: string;
};

/**
 * The SSM parameters the platform publishes on its deployed stages, under
 * `platformParameterPath(stage)/network`, for an External App to put its own
 * cluster and servers in the platform's private subnets (ADR 0026): the VPC
 * id, the private subnet ids (a `StringList`) and the NAT instance's security
 * group id. Nothing is published under `sst dev`, where databases are local.
 * The names are part of the Shell–App contract: rename one by expand and
 * contract.
 */
export function platformNetworkParameters(
  stage: string,
): Record<keyof PlatformNetwork, string> {
  const network = `${platformParameterPath(stage)}/network`;
  return {
    vpcId: `${network}/vpc-id`,
    privateSubnetIds: `${network}/private-subnet-ids`,
    natSecurityGroupId: `${network}/nat-security-group-id`,
  };
}

/**
 * The platform's private network on `stage`, from the parameters read under
 * `platformParameterPath(stage)`. Throws when the platform's stage hasn't
 * published it: it hasn't been deployed (`sst dev` publishes no network).
 */
export function platformNetworkProperties({
  stage,
  parameters,
}: {
  stage: string;
  parameters: { name: string; value: string }[];
}): PlatformNetwork {
  const names = platformNetworkParameters(stage);
  const values = new Map(parameters.map(({ name, value }) => [name, value]));
  const read = (name: string) => {
    const value = values.get(name);
    if (value === undefined) {
      throw new Error(
        `no platform network on stage \`${stage}\`: deploy the platform to \`${stage}\` first`,
      );
    }
    return value;
  };
  return {
    vpcId: read(names.vpcId),
    privateSubnetIds: read(names.privateSubnetIds).split(","),
    natSecurityGroupId: read(names.natSecurityGroupId),
  };
}

/**
 * A stage's Auth0 FGA store, as an External App reads it (ADR 0039): where
 * it is, and the model the platform's servers ask under. Its credentials are
 * its own `holidays` client's, never the platform's.
 */
export type PlatformFga = {
  apiUrl: string;
  issuer: string;
  storeId: string;
  modelId: string;
};

/**
 * The SSM parameters the platform publishes on stages with Auth0 FGA (`qa`
 * and production), under `platformParameterPath(stage)/fga`, for an External
 * App to ask FGA itself (ADRs 0036, 0039): the API URL, the token issuer,
 * the store id and the model id the deploy pinned. The names are part of the
 * Shell–App contract: rename one by expand and contract.
 */
export function platformFgaParameters(
  stage: string,
): Record<keyof PlatformFga, string> {
  const fga = `${platformParameterPath(stage)}/fga`;
  return {
    apiUrl: `${fga}/api-url`,
    issuer: `${fga}/issuer`,
    storeId: `${fga}/store-id`,
    modelId: `${fga}/model-id`,
  };
}

/**
 * The stage's Auth0 FGA store, from the parameters read under
 * `platformParameterPath(stage)/fga`. Throws when the platform hasn't
 * published it: the stage has no Auth0 FGA.
 */
export function platformFgaProperties({
  stage,
  parameters,
}: {
  stage: string;
  parameters: { name: string; value: string }[];
}): PlatformFga {
  const names = platformFgaParameters(stage);
  const values = new Map(parameters.map(({ name, value }) => [name, value]));
  const read = (name: string) => {
    const value = values.get(name);
    if (value === undefined) {
      throw new Error(
        `no FGA on stage \`${stage}\`: only stages with Auth0 FGA publish it, once deployed`,
      );
    }
    return value;
  };
  return {
    apiUrl: read(names.apiUrl),
    issuer: read(names.issuer),
    storeId: read(names.storeId),
    modelId: read(names.modelId),
  };
}

/** The platform's links an External App rebuilds (ADR 0025). */
export type PlatformLinkName =
  | "Auth0"
  | RecordName
  | "ImpersonationLookup"
  | NudgeLinkName
  | "Credential"
  | "GatewayCredential"
  | "HomeCredential";

/** The server-side Nudge links (ADR 0068): no `iot:Publish` among them. */
type NudgeLinkName = "Realtime" | "Nudges" | "NudgesSecret";

const nudgeLinkNames: NudgeLinkName[] = ["Realtime", "Nudges", "NudgesSecret"];

const platformLinkNames: PlatformLinkName[] = [
  "Auth0",
  "SignOutRecord",
  "ImpersonationRecord",
  "ImpersonationLookup",
  ...nudgeLinkNames,
  "Credential",
  "GatewayCredential",
  "HomeCredential",
];

/**
 * The links a stage may lack without failing an External App's deploy: each
 * is rebuilt with its properties empty there. The gateway's (ADR 0101), so
 * that an App deploys before or after the platform publishes them, or on a
 * stage with no gateway, and refuses the gateway's credential until then.
 * Home's (ADR 0107) for the same reason: it joined the contract after the
 * rest, and most Apps never check it.
 */
const optionalLinkNames: PlatformLinkName[] = [
  "GatewayCredential",
  "HomeCredential",
];

/**
 * The properties of the platform's links, rebuilt for an External App's deploy
 * on `stage` from the parameters read under `platformParameterPath(stage)`, in the
 * shapes the platform's own links have, so `@poc/auth` reads them unchanged.
 * With `nudges`, the server-side Nudge links too, for an App whose pages
 * hear Nudges (ADR 0068). Throws when the platform hasn't published one,
 * but for `GatewayCredential` and `HomeCredential`, whose properties are
 * then all empty.
 */
export function platformLinkProperties({
  stage,
  level,
  parameters,
  nudges = false,
}: {
  stage: string;
  level: number;
  parameters: { name: string; value: string }[];
  nudges?: boolean;
}): Partial<Record<PlatformLinkName, Record<string, string>>> {
  const names = platformParameters(stage);
  const values = new Map(parameters.map(({ name, value }) => [name, value]));
  const read = (name: string) => {
    const value = values.get(name);
    if (value === undefined) throw noPlatformStage(stage);
    return value;
  };
  checkContract({ level, floor: Number(read(names.contract)) });
  return Object.fromEntries(
    Object.keys(platformLinkGrants(stage, { nudges })).map((key) => {
      const link = key as PlatformLinkName;
      const properties = Object.entries<string>(names[link]);
      const lacking =
        optionalLinkNames.includes(link) &&
        !properties.every(([, name]) => values.has(name));
      return [
        link,
        Object.fromEntries(
          properties.map(([property, name]) => [
            property,
            lacking ? "" : read(name),
          ]),
        ),
      ];
    }),
  );
}

/**
 * The platform's links an External App rebuilds on `stage`, by name, each
 * with the DynamoDB actions it grants on its record's table: only reads
 * (`readActions`), since only the Shell changes the records. `Auth0`,
 * `Credential`, `GatewayCredential`, `HomeCredential` and
 * `ImpersonationLookup` grant nothing. `ImpersonationRecord` and `ImpersonationLookup` are off `qa` only, as the platform's are. With
 * `nudges`, the server-side Nudge links too, granting nothing: the App only
 * hands its pages tokens to subscribe, and never publishes (ADR 0068).
 */
export function platformLinkGrants(
  stage: string,
  { nudges = false }: { nudges?: boolean } = {},
): Partial<Record<PlatformLinkName, string[]>> {
  const shared = {
    Auth0: [],
    SignOutRecord: readActions,
    Credential: [],
    GatewayCredential: [],
    HomeCredential: [],
  };
  return {
    ...shared,
    ...(impersonates(stage) && {
      ImpersonationRecord: readActions,
      ImpersonationLookup: [],
    }),
    ...(nudges && Object.fromEntries(nudgeLinkNames.map((name) => [name, []]))),
  };
}

/**
 * Whether the platform has Impersonation on `stage` (ADR 0015): on every
 * stage sharing the dev tenant, so every one but `qa`.
 */
function impersonates(stage: string) {
  return stage !== "qa";
}

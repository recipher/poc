import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  appContractParameter,
  checkContract,
  checkContractFloor,
  busPublishActions,
  impersonationEnvironment,
  maintenanceParameter,
  maintenanceParameterArn,
  platformBusParameters,
  platformBusParameterValues,
  platformBusProperties,
  platformFgaParameters,
  platformFgaProperties,
  platformLinkGrants,
  platformLinkProperties,
  platformNetworkParameters,
  platformNetworkProperties,
  platformParameterPath,
  platformParameters,
  platformParameterValues,
  publishedContractLevels,
  recordActions,
  writeActions,
} from "./infra";

// Only the Shell changes the records keyed by `sid`: it records sign-outs
// (ADR 0005) and starts and ends Impersonations (ADR 0015). Settings also
// records the sign-out that ends a confirmed Email change (ADR 0031). Every
// other App only checks them, External Apps included.
describe("recordActions", () => {
  it("lets the Shell record sign-outs, and start and end Impersonations", () => {
    expect(recordActions("shell")).toEqual({
      SignOutRecord: ["dynamodb:GetItem", "dynamodb:PutItem"],
      ImpersonationRecord: [
        "dynamodb:GetItem",
        "dynamodb:PutItem",
        "dynamodb:DeleteItem",
      ],
    });
  });

  it("lets Settings record sign-outs too, and only read Impersonations", () => {
    expect(recordActions("settings")).toEqual({
      SignOutRecord: ["dynamodb:GetItem", "dynamodb:PutItem"],
      ImpersonationRecord: ["dynamodb:GetItem"],
    });
  });

  it.each([
    "home",
    "worker",
    "account",
    "access",
    "service",
    "inbox",
    "holidays",
  ])("lets %s only read both records", (app) => {
    expect(recordActions(app)).toEqual({
      SignOutRecord: ["dynamodb:GetItem"],
      ImpersonationRecord: ["dynamodb:GetItem"],
    });
  });
});

// What a writer link grants, and so whether a package gets one.
describe("writeActions", () => {
  it("gives the Shell writes on both records", () => {
    expect(writeActions("shell", "SignOutRecord")).toEqual([
      "dynamodb:PutItem",
    ]);
    expect(writeActions("shell", "ImpersonationRecord")).toEqual([
      "dynamodb:PutItem",
      "dynamodb:DeleteItem",
    ]);
  });

  it("gives Settings writes on the sign-out record alone", () => {
    expect(writeActions("settings", "SignOutRecord")).toEqual([
      "dynamodb:PutItem",
    ]);
    expect(writeActions("settings", "ImpersonationRecord")).toEqual([]);
  });

  it.each([
    "home",
    "worker",
    "account",
    "access",
    "service",
    "inbox",
    "holidays",
  ])("gives %s no writes", (app) => {
    expect(writeActions(app, "SignOutRecord")).toEqual([]);
    expect(writeActions(app, "ImpersonationRecord")).toEqual([]);
  });
});

// `POC_IMPERSONATE` (ADR 0015) for each package's environment, under
// `sst dev` only, from the developer's environment, else the project's `.env`.
describe("impersonationEnvironment", () => {
  function projectWithDotEnv(contents: string) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "poc-infra-"));
    fs.writeFileSync(path.join(root, ".env"), contents);
    return root;
  }

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("gives nothing outside dev", () => {
    vi.stubEnv("POC_IMPERSONATE", "bob@example.com");
    const root = projectWithDotEnv("POC_IMPERSONATE=carol@example.com\n");

    expect(impersonationEnvironment({ dev: false, root })).toEqual({});
  });

  it("reads .env from the given root", () => {
    vi.stubEnv("POC_IMPERSONATE", undefined);
    const root = projectWithDotEnv("POC_IMPERSONATE=carol@example.com\n");

    expect(impersonationEnvironment({ dev: true, root })).toEqual({
      POC_IMPERSONATE: "carol@example.com",
    });
  });

  it("prefers the environment over .env", () => {
    vi.stubEnv("POC_IMPERSONATE", "bob@example.com");
    const root = projectWithDotEnv("POC_IMPERSONATE=carol@example.com\n");

    expect(impersonationEnvironment({ dev: true, root })).toEqual({
      POC_IMPERSONATE: "bob@example.com",
    });
  });

  it("gives nothing in dev when neither sets it", () => {
    vi.stubEnv("POC_IMPERSONATE", undefined);
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "poc-infra-"));

    expect(impersonationEnvironment({ dev: true, root })).toEqual({});
  });
});

// The SSM parameters the platform publishes and each External App reads
// (ADR 0025), and the Contract floor and levels (ADR 0024). Part of the
// Shell–App contract: renaming one goes by expand and contract.
describe("platformParameters", () => {
  it("names the platform's values under /poc/<stage>/platform", () => {
    expect(platformParameters("alice")).toEqual({
      Auth0: {
        domain: "/poc/alice/platform/auth0/domain",
        shellClientId: "/poc/alice/platform/auth0/shell-client-id",
      },
      SignOutRecord: { name: "/poc/alice/platform/sign-out-record/name" },
      ImpersonationRecord: {
        name: "/poc/alice/platform/impersonation-record/name",
      },
      ImpersonationLookup: {
        domain: "/poc/alice/platform/impersonation-lookup/domain",
        clientId: "/poc/alice/platform/impersonation-lookup/client-id",
        clientSecret: "/poc/alice/platform/impersonation-lookup/client-secret",
      },
      Realtime: {
        endpoint: "/poc/alice/platform/realtime/endpoint",
        authorizer: "/poc/alice/platform/realtime/authorizer",
      },
      Nudges: { topicPrefix: "/poc/alice/platform/nudges/topic-prefix" },
      NudgesSecret: { secret: "/poc/alice/platform/nudges-secret/secret" },
      Credential: {
        publicKeys: "/poc/alice/platform/credential/public-keys",
      },
      GatewayCredential: {
        publicKeys: "/poc/alice/platform/gateway-credential/public-keys",
        audience: "/poc/alice/platform/gateway-credential/audience",
        clientId: "/poc/alice/platform/gateway-credential/client-id",
      },
      HomeCredential: {
        publicKeys: "/poc/alice/platform/home-credential/public-keys",
        clientId: "/poc/alice/platform/home-credential/client-id",
      },
      contract: "/poc/alice/platform/contract",
    });
  });
});

describe("platformParameterPath", () => {
  it("is where the platform publishes on a stage", () => {
    expect(platformParameterPath("alice")).toBe("/poc/alice/platform");
  });
});

// What the platform's deploy writes, from its shared links' properties.
describe("platformParameterValues", () => {
  it("pairs each link property with its parameter, the client secret a SecureString", () => {
    expect(
      platformParameterValues("alice", {
        Auth0: { domain: "auth.example.com", shellClientId: "shell-client" },
        SignOutRecord: { name: "sign-out-table" },
        ImpersonationRecord: { name: "impersonation-table" },
        ImpersonationLookup: {
          domain: "tenant.auth0.com",
          clientId: "lookup-client",
          clientSecret: "lookup-secret",
        },
      }),
    ).toEqual([
      {
        id: "Auth0Domain",
        name: "/poc/alice/platform/auth0/domain",
        type: "String",
        value: "auth.example.com",
      },
      {
        id: "Auth0ShellClientId",
        name: "/poc/alice/platform/auth0/shell-client-id",
        type: "String",
        value: "shell-client",
      },
      {
        id: "SignOutRecordName",
        name: "/poc/alice/platform/sign-out-record/name",
        type: "String",
        value: "sign-out-table",
      },
      {
        id: "ImpersonationRecordName",
        name: "/poc/alice/platform/impersonation-record/name",
        type: "String",
        value: "impersonation-table",
      },
      {
        id: "ImpersonationLookupDomain",
        name: "/poc/alice/platform/impersonation-lookup/domain",
        type: "String",
        value: "tenant.auth0.com",
      },
      {
        id: "ImpersonationLookupClientId",
        name: "/poc/alice/platform/impersonation-lookup/client-id",
        type: "String",
        value: "lookup-client",
      },
      {
        id: "ImpersonationLookupClientSecret",
        name: "/poc/alice/platform/impersonation-lookup/client-secret",
        type: "SecureString",
        value: "lookup-secret",
      },
    ]);
  });

  it("publishes the Nudge links, their secret a SecureString", () => {
    expect(
      platformParameterValues("alice", {
        Realtime: { endpoint: "iot.example.com", authorizer: "authoriser" },
        Nudges: { topicPrefix: "poc/alice" },
        NudgesSecret: { secret: "nudges-secret" },
      }),
    ).toEqual([
      {
        id: "RealtimeEndpoint",
        name: "/poc/alice/platform/realtime/endpoint",
        type: "String",
        value: "iot.example.com",
      },
      {
        id: "RealtimeAuthorizer",
        name: "/poc/alice/platform/realtime/authorizer",
        type: "String",
        value: "authoriser",
      },
      {
        id: "NudgesTopicPrefix",
        name: "/poc/alice/platform/nudges/topic-prefix",
        type: "String",
        value: "poc/alice",
      },
      {
        id: "NudgesSecretSecret",
        name: "/poc/alice/platform/nudges-secret/secret",
        type: "SecureString",
        value: "nudges-secret",
      },
    ]);
  });

  // One parameter, holding a list, so a key rotates by publishing the next
  // one beside it (ADR 0091).
  it("publishes the credential's public keys as one String", () => {
    expect(
      platformParameterValues("alice", {
        Credential: { publicKeys: '["a-public-key"]' },
      }),
    ).toEqual([
      {
        id: "CredentialPublicKeys",
        name: "/poc/alice/platform/credential/public-keys",
        type: "String",
        value: '["a-public-key"]',
      },
    ]);
  });

  it("publishes what the gateway's credential is checked by in parameters of its own", () => {
    expect(
      platformParameterValues("qa", {
        GatewayCredential: {
          publicKeys: '["a-public-key"]',
          audience: "https://tools.example.com",
          clientId: "gateway-client",
        },
      }).map(({ name, type, value }) => [name, type, value]),
    ).toEqual([
      [
        "/poc/qa/platform/gateway-credential/public-keys",
        "String",
        '["a-public-key"]',
      ],
      [
        "/poc/qa/platform/gateway-credential/audience",
        "String",
        "https://tools.example.com",
      ],
      [
        "/poc/qa/platform/gateway-credential/client-id",
        "String",
        "gateway-client",
      ],
    ]);
  });

  it("publishes what Home's credential is checked by, beside the Shell's", () => {
    expect(
      platformParameterValues("qa", {
        HomeCredential: {
          publicKeys: '["a-public-key"]',
          clientId: "home-client",
        },
      }),
    ).toEqual([
      {
        id: "HomeCredentialPublicKeys",
        name: "/poc/qa/platform/home-credential/public-keys",
        type: "String",
        value: '["a-public-key"]',
      },
      {
        id: "HomeCredentialClientId",
        name: "/poc/qa/platform/home-credential/client-id",
        type: "String",
        value: "home-client",
      },
    ]);
  });

  it("skips the links a stage lacks", () => {
    expect(
      platformParameterValues("qa", {
        Auth0: { domain: "auth.example.com", shellClientId: "shell-client" },
        SignOutRecord: { name: "sign-out-table" },
      }).map(({ id }) => id),
    ).toEqual(["Auth0Domain", "Auth0ShellClientId", "SignOutRecordName"]);
  });

  it("fails when a link lacks a property", () => {
    expect(() =>
      platformParameterValues("qa", {
        Auth0: { domain: "auth.example.com" },
        SignOutRecord: { name: "sign-out-table" },
      }),
    ).toThrow("the `Auth0` link has no `shellClientId` to publish");
  });
});

describe("appContractParameter", () => {
  it("names an External App's Contract level under /poc/<stage>/apps/<slug>", () => {
    expect(appContractParameter("qa", "holidays")).toBe(
      "/poc/qa/apps/holidays/contract",
    );
  });
});

// What the platform's deploy reads back from under `/poc/<stage>/apps`.
describe("publishedContractLevels", () => {
  it("reads each External App's level by its slug", () => {
    expect(
      publishedContractLevels("alice", [
        { name: "/poc/alice/apps/holidays/contract", value: "2" },
        { name: "/poc/alice/apps/rota/contract", value: "1" },
      ]),
    ).toEqual({ holidays: 2, rota: 1 });
  });

  it("ignores other parameters", () => {
    expect(
      publishedContractLevels("alice", [
        { name: "/poc/alice/apps/holidays/contract", value: "2" },
        { name: "/poc/alice/apps/holidays/other", value: "9" },
        { name: "/poc/bob/apps/rota/contract", value: "1" },
      ]),
    ).toEqual({ holidays: 2 });
  });
});

// The platform's deploy refuses to raise the floor past an External App's
// published level on its stage (ADR 0024).
describe("checkContractFloor", () => {
  it("allows any floor when no External App has published a level", () => {
    expect(() =>
      checkContractFloor({ floor: 5, current: 1, levels: {} }),
    ).not.toThrow();
  });

  it("allows a floor at or below every published level", () => {
    expect(() =>
      checkContractFloor({
        floor: 2,
        current: 1,
        levels: { holidays: 2, rota: 3 },
      }),
    ).not.toThrow();
  });

  it("refuses a floor above any published level, naming the External App", () => {
    const raise = () =>
      checkContractFloor({
        floor: 3,
        current: 2,
        levels: { holidays: 2, rota: 3 },
      });

    expect(raise).toThrow(
      "can't raise the Contract floor to 3: holidays is at 2. Re-vendor and deploy it first",
    );
  });

  it("allows keeping the current floor", () => {
    expect(() =>
      checkContractFloor({ floor: 2, current: 2, levels: { holidays: 1 } }),
    ).not.toThrow();
  });
});

// An External App's deploy (ADR 0024): its vendored Contract level against
// the platform's Contract floor.
describe("checkContract", () => {
  it("passes a level equal to the floor", () => {
    expect(() => checkContract({ level: 2, floor: 2 })).not.toThrow();
  });

  it("passes a level above the floor", () => {
    expect(() => checkContract({ level: 3, floor: 2 })).not.toThrow();
  });

  it("fails a level below the floor, telling you to re-vendor", () => {
    expect(() => checkContract({ level: 1, floor: 2 })).toThrow(
      "the vendored Contract level 1 is below the platform's Contract floor 2: re-vendor `@poc/*`",
    );
  });
});

// What the platform publishes under `/poc/<stage>/platform/…`, as read back
// by an External App's deploy (ADR 0025).
function published(stage: string, impersonation: boolean) {
  const platform = `/poc/${stage}/platform`;
  return [
    { name: `${platform}/auth0/domain`, value: "auth.example.com" },
    { name: `${platform}/auth0/shell-client-id`, value: "shell-client" },
    { name: `${platform}/sign-out-record/name`, value: "sign-out-table" },
    { name: `${platform}/credential/public-keys`, value: '["a-public-key"]' },
    { name: `${platform}/contract`, value: "1" },
    ...(impersonation
      ? [
          {
            name: `${platform}/impersonation-record/name`,
            value: "impersonation-table",
          },
          {
            name: `${platform}/impersonation-lookup/domain`,
            value: "tenant.auth0.com",
          },
          {
            name: `${platform}/impersonation-lookup/client-id`,
            value: "lookup-client",
          },
          {
            name: `${platform}/impersonation-lookup/client-secret`,
            value: "lookup-secret",
          },
        ]
      : []),
  ];
}

// The server-side Nudge links, as the platform publishes them (ADR 0068).
function publishedNudges(stage: string) {
  const platform = `/poc/${stage}/platform`;
  return [
    { name: `${platform}/realtime/endpoint`, value: "iot.example.com" },
    { name: `${platform}/realtime/authorizer`, value: "authoriser" },
    { name: `${platform}/nudges/topic-prefix`, value: `poc/${stage}` },
    { name: `${platform}/nudges-secret/secret`, value: "nudges-secret" },
  ];
}

describe("platformLinkProperties", () => {
  it("rebuilds all five links on a personal stage", () => {
    expect(
      platformLinkProperties({
        stage: "johnny",
        level: 1,
        parameters: published("johnny", true),
      }),
    ).toEqual({
      Auth0: { domain: "auth.example.com", shellClientId: "shell-client" },
      SignOutRecord: { name: "sign-out-table" },
      Credential: { publicKeys: '["a-public-key"]' },
      GatewayCredential: { publicKeys: "", audience: "", clientId: "" },
      HomeCredential: { publicKeys: "", clientId: "" },
      ImpersonationRecord: { name: "impersonation-table" },
      ImpersonationLookup: {
        domain: "tenant.auth0.com",
        clientId: "lookup-client",
        clientSecret: "lookup-secret",
      },
    });
  });

  // An App can't check a credential without the key, so can't serve a Tool
  // (ADR 0091): the platform's stage deploys first.
  it("fails when the platform hasn't published the credential's public keys", () => {
    expect(() =>
      platformLinkProperties({
        stage: "qa",
        level: 1,
        parameters: published("qa", false).filter(
          ({ name }) => name !== "/poc/qa/platform/credential/public-keys",
        ),
      }),
    ).toThrow(
      "no platform stage `qa`: run the platform's `sst dev` on `qa` first",
    );
  });

  // The platform may not have the gateway, or not have deployed it (ADR
  // 0101): the App deploys, and refuses the gateway's credential.
  it.each([
    ["all it publishes for the gateway's credential", 3, "keys"],
    ["none of it, when part is missing", 2, ""],
  ])("rebuilds %s", (_, count, publicKeys) => {
    const gateway = `/poc/qa/platform/gateway-credential`;
    const parameters = [
      { name: `${gateway}/public-keys`, value: "keys" },
      { name: `${gateway}/audience`, value: "api" },
      { name: `${gateway}/client-id`, value: "client" },
    ].slice(0, count);
    expect(
      platformLinkProperties({
        stage: "qa",
        level: 1,
        parameters: [...published("qa", false), ...parameters],
      }).GatewayCredential,
    ).toEqual(
      publicKeys
        ? { publicKeys, audience: "api", clientId: "client" }
        : { publicKeys: "", audience: "", clientId: "" },
    );
  });

  // Added to the contract after the rest (ADR 0107): an App deploys against
  // a platform from before it, and refuses Home's credential until then.
  it.each([
    [
      "what Home's credential is checked by",
      2,
      { publicKeys: "keys", clientId: "home-client" },
    ],
    ["none of it, when part is missing", 1, { publicKeys: "", clientId: "" }],
  ])("rebuilds %s", (_, count, rebuilt) => {
    const home = "/poc/qa/platform/home-credential";
    const parameters = [
      { name: `${home}/public-keys`, value: "keys" },
      { name: `${home}/client-id`, value: "home-client" },
    ].slice(0, count);

    expect(
      platformLinkProperties({
        stage: "qa",
        level: 1,
        parameters: [...published("qa", false), ...parameters],
      }).HomeCredential,
    ).toEqual(rebuilt);
  });

  it("rebuilds no Impersonation links on qa", () => {
    expect(
      platformLinkProperties({
        stage: "qa",
        level: 1,
        parameters: published("qa", false),
      }),
    ).toEqual({
      Auth0: { domain: "auth.example.com", shellClientId: "shell-client" },
      SignOutRecord: { name: "sign-out-table" },
      Credential: { publicKeys: '["a-public-key"]' },
      GatewayCredential: { publicKeys: "", audience: "", clientId: "" },
      HomeCredential: { publicKeys: "", clientId: "" },
    });
  });

  it("rebuilds the Nudge links for an App whose pages hear Nudges", () => {
    expect(
      platformLinkProperties({
        stage: "qa",
        level: 1,
        parameters: [...published("qa", false), ...publishedNudges("qa")],
        nudges: true,
      }),
    ).toEqual({
      Auth0: { domain: "auth.example.com", shellClientId: "shell-client" },
      SignOutRecord: { name: "sign-out-table" },
      Credential: { publicKeys: '["a-public-key"]' },
      GatewayCredential: { publicKeys: "", audience: "", clientId: "" },
      HomeCredential: { publicKeys: "", clientId: "" },
      Realtime: { endpoint: "iot.example.com", authorizer: "authoriser" },
      Nudges: { topicPrefix: "poc/qa" },
      NudgesSecret: { secret: "nudges-secret" },
    });
  });

  it("rebuilds no Nudge links for an App that doesn't ask for them", () => {
    expect(
      Object.keys(
        platformLinkProperties({
          stage: "qa",
          level: 1,
          parameters: [...published("qa", false), ...publishedNudges("qa")],
        }),
      ),
    ).toEqual([
      "Auth0",
      "SignOutRecord",
      "Credential",
      "GatewayCredential",
      "HomeCredential",
    ]);
  });

  it("fails when Nudge links are asked for and the platform hasn't published them", () => {
    expect(() =>
      platformLinkProperties({
        stage: "qa",
        level: 1,
        parameters: published("qa", false),
        nudges: true,
      }),
    ).toThrow(
      "no platform stage `qa`: run the platform's `sst dev` on `qa` first",
    );
  });

  it("fails when the platform hasn't run on the stage", () => {
    expect(() =>
      platformLinkProperties({ stage: "johnny", level: 1, parameters: [] }),
    ).toThrow(
      "no platform stage `johnny`: run the platform's `sst dev` on `johnny` first",
    );
  });

  it("fails when a personal stage lacks Impersonation's values", () => {
    expect(() =>
      platformLinkProperties({
        stage: "johnny",
        level: 1,
        parameters: published("johnny", false),
      }),
    ).toThrow(
      "no platform stage `johnny`: run the platform's `sst dev` on `johnny` first",
    );
  });

  it("fails when the platform hasn't published its Contract floor", () => {
    expect(() =>
      platformLinkProperties({
        stage: "qa",
        level: 1,
        parameters: published("qa", false).filter(
          ({ name }) => name !== "/poc/qa/platform/contract",
        ),
      }),
    ).toThrow(
      "no platform stage `qa`: run the platform's `sst dev` on `qa` first",
    );
  });

  it("fails when the vendored Contract level is below the floor", () => {
    expect(() =>
      platformLinkProperties({
        stage: "qa",
        level: 0,
        parameters: published("qa", false),
      }),
    ).toThrow("re-vendor `@poc/*`");
  });
});

// Only `dynamodb:GetItem` on the records: only the Shell changes them.
describe("platformLinkGrants", () => {
  // The public keys are no secret, and only the Shell holds the private one.
  it("grants reads on both records on a personal stage", () => {
    expect(platformLinkGrants("johnny")).toEqual({
      Auth0: [],
      SignOutRecord: ["dynamodb:GetItem"],
      Credential: [],
      GatewayCredential: [],
      HomeCredential: [],
      ImpersonationRecord: ["dynamodb:GetItem"],
      ImpersonationLookup: [],
    });
  });

  it("grants reads on the sign-out record only on qa", () => {
    expect(platformLinkGrants("qa")).toEqual({
      Auth0: [],
      SignOutRecord: ["dynamodb:GetItem"],
      Credential: [],
      GatewayCredential: [],
      HomeCredential: [],
    });
  });

  // An External App only subscribes: never `iot:Publish` (ADR 0068).
  it("grants nothing with the Nudge links", () => {
    expect(platformLinkGrants("qa", { nudges: true })).toEqual({
      Auth0: [],
      SignOutRecord: ["dynamodb:GetItem"],
      Credential: [],
      GatewayCredential: [],
      HomeCredential: [],
      Realtime: [],
      Nudges: [],
      NudgesSecret: [],
    });
  });
});

// The platform's private network, for an External App's own cluster and
// servers (ADR 0026), published only on deployed stages.
describe("platformNetworkParameters", () => {
  it("names the network's parameters under the platform's path", () => {
    expect(platformNetworkParameters("qa")).toEqual({
      vpcId: "/poc/qa/platform/network/vpc-id",
      privateSubnetIds: "/poc/qa/platform/network/private-subnet-ids",
      natSecurityGroupId: "/poc/qa/platform/network/nat-security-group-id",
    });
  });
});

describe("platformFgaParameters", () => {
  it("names FGA's parameters under the platform's path", () => {
    expect(platformFgaParameters("qa")).toEqual({
      apiUrl: "/poc/qa/platform/fga/api-url",
      issuer: "/poc/qa/platform/fga/issuer",
      storeId: "/poc/qa/platform/fga/store-id",
      modelId: "/poc/qa/platform/fga/model-id",
    });
  });
});

describe("platformFgaProperties", () => {
  const fga = [
    { name: "/poc/qa/platform/fga/api-url", value: "https://api.eu1.fga.dev" },
    { name: "/poc/qa/platform/fga/issuer", value: "auth.fga.dev" },
    { name: "/poc/qa/platform/fga/store-id", value: "01STORE" },
    { name: "/poc/qa/platform/fga/model-id", value: "01MODEL" },
    { name: "/poc/qa/platform/contract", value: "2" },
  ];

  it("reads the store's settings back", () => {
    expect(platformFgaProperties({ stage: "qa", parameters: fga })).toEqual({
      apiUrl: "https://api.eu1.fga.dev",
      issuer: "auth.fga.dev",
      storeId: "01STORE",
      modelId: "01MODEL",
    });
  });

  it("says the stage has no FGA when one is missing", () => {
    expect(() =>
      platformFgaProperties({ stage: "qa", parameters: fga.slice(1) }),
    ).toThrow("no FGA on stage `qa`");
  });
});

describe("platformNetworkProperties", () => {
  const network = [
    { name: "/poc/qa/platform/network/vpc-id", value: "vpc-1" },
    {
      name: "/poc/qa/platform/network/private-subnet-ids",
      value: "subnet-a,subnet-b",
    },
    {
      name: "/poc/qa/platform/network/nat-security-group-id",
      value: "sg-nat",
    },
  ];

  it("reads the VPC, both private subnets and the NAT's security group", () => {
    expect(
      platformNetworkProperties({
        stage: "qa",
        parameters: [...published("qa", false), ...network],
      }),
    ).toEqual({
      vpcId: "vpc-1",
      privateSubnetIds: ["subnet-a", "subnet-b"],
      natSecurityGroupId: "sg-nat",
    });
  });

  it("fails when the platform's stage hasn't published its network", () => {
    expect(() =>
      platformNetworkProperties({
        stage: "qa",
        parameters: published("qa", false),
      }),
    ).toThrow(
      "no platform network on stage `qa`: deploy the platform to `qa` first",
    );
  });

  it("fails when part of the network is missing", () => {
    expect(() =>
      platformNetworkProperties({ stage: "qa", parameters: network.slice(1) }),
    ).toThrow(
      "no platform network on stage `qa`: deploy the platform to `qa` first",
    );
  });
});

// The platform's Bus, which an External App announces on (ADR 0028).
describe("platformBusParameters", () => {
  it("names the Bus's name and ARN under the stage's platform path", () => {
    expect(platformBusParameters("alice")).toEqual({
      name: "/poc/alice/platform/bus/name",
      arn: "/poc/alice/platform/bus/arn",
    });
  });
});

describe("platformBusParameterValues", () => {
  it("gives the Bus's name and ARN, each a String with its resource id", () => {
    expect(
      platformBusParameterValues("qa", {
        name: "poc-qa-BusBus",
        arn: "arn:aws:events:eu-west-2:123:event-bus/poc-qa-BusBus",
      }),
    ).toEqual([
      {
        id: "BusName",
        name: "/poc/qa/platform/bus/name",
        type: "String",
        value: "poc-qa-BusBus",
      },
      {
        id: "BusArn",
        name: "/poc/qa/platform/bus/arn",
        type: "String",
        value: "arn:aws:events:eu-west-2:123:event-bus/poc-qa-BusBus",
      },
    ]);
  });
});

describe("platformBusProperties", () => {
  it("reads the Bus's name and ARN back", () => {
    expect(
      platformBusProperties({
        stage: "qa",
        parameters: [
          ...published("qa", false),
          { name: "/poc/qa/platform/bus/name", value: "poc-qa-BusBus" },
          { name: "/poc/qa/platform/bus/arn", value: "arn:bus" },
        ],
      }),
    ).toEqual({ name: "poc-qa-BusBus", arn: "arn:bus" });
  });

  it("fails when the platform hasn't published its Bus on the stage", () => {
    expect(() =>
      platformBusProperties({
        stage: "johnny",
        parameters: [
          { name: "/poc/johnny/platform/bus/name", value: "poc-johnny-Bus" },
        ],
      }),
    ).toThrow(
      "no platform stage `johnny`: run the platform's `sst dev` on `johnny` first",
    );
  });
});

// Only putting Events on the Bus: what announces gets nothing more.
describe("busPublishActions", () => {
  it("is PutEvents alone", () => {
    expect(busPublishActions).toEqual(["events:PutEvents"]);
  });
});

describe("maintenanceParameter", () => {
  it("is the switch under the platform's path", () => {
    expect(maintenanceParameter("alice")).toBe(
      "/poc/alice/platform/maintenance",
    );
  });
});

describe("maintenanceParameterArn", () => {
  it("is the switch's ARN, for an External App's grant", () => {
    expect(
      maintenanceParameterArn({
        stage: "qa",
        region: "eu-west-2",
        account: "123456789012",
      }),
    ).toBe(
      "arn:aws:ssm:eu-west-2:123456789012:parameter/poc/qa/platform/maintenance",
    );
  });
});

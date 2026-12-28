// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// What each stage declares of Files' storage and scanning (ADR 0112), run
// with SST's globals stood in for: every resource is recorded with its
// options, each output is already its value, and nothing reaches AWS.

const account = "111122223333";
const region = "eu-west-2";

/** What an output or an ID stands for here, and `apply` over it. */
const settled = (value: unknown): unknown => {
  const boxed: object =
    typeof value === "object" && value !== null
      ? value
      : Object(value === undefined ? {} : value);
  return Object.defineProperty(boxed, "apply", {
    value: (use: (value: unknown) => unknown) => use(value),
    configurable: true,
  });
};

/** A value as JSON would have it, so a boxed string is the string. */
const plain = <T>(value: unknown) => JSON.parse(JSON.stringify(value)) as T;

interface Declared {
  type: string;
  args: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  options: { retainOnDelete?: boolean };
}

/** What `stage` declares, by name, and what it's given back. */
async function declareOn(stage: string, dev = false) {
  vi.resetModules();
  const declared = new Map<string, Declared>();

  const arnOf = (type: string, name: string) =>
    ({
      "aws.s3.Bucket": `arn:aws:s3:::${stage}-${name}`,
      "aws.kms.Key": `arn:aws:kms:${region}:${account}:key/${name}`,
      "aws.iam.Role": `arn:aws:iam::${account}:role/${name}`,
      "aws.cloudwatch.EventRule": `arn:aws:events:${region}:${account}:rule/${name}`,
      "sst.aws.Queue": `arn:aws:sqs:${region}:${account}:${name}`,
    })[type] ?? `arn:${type}:${name}`;

  class Resource {
    constructor(
      type: string,
      name: string,
      args: Record<string, unknown> = {},
      options: Declared["options"] = {},
    ) {
      const transform = args.transform as
        { queue?: (args: object) => void } | undefined;
      const own = { ...args };
      transform?.queue?.(own);
      declared.set(name, { type, args: own, options });
      Object.assign(this, {
        id: settled(name),
        arn: settled(arnOf(type, name)),
        name: settled(name),
        bucket: settled(`${stage}-${name}`),
        url: `https://sqs/${name}`,
        nodes: { logGroup: settled({ name: `/aws/lambda/${name}` }) },
      });
    }
  }
  /** `aws.s3.Bucket` and the like, by whatever path. */
  const namespace = (path: string): unknown =>
    new Proxy(class {}, {
      get: (_, key: string) => namespace(`${path}.${key}`),
      construct: (_, [name, args, options]) =>
        new Resource(path, name, args, options),
    });
  const aws = new Proxy(
    {},
    {
      get: (_, key: string) =>
        key === "getRegionOutput"
          ? () => ({ region })
          : key === "getCallerIdentityOutput"
            ? () => ({ accountId: account })
            : namespace(`aws.${key}`),
    },
  );
  vi.stubGlobal("aws", aws);
  vi.stubGlobal("sst", {
    aws: namespace("sst.aws"),
    x: namespace("sst.x"),
    Linkable: namespace("sst.Linkable"),
  });
  vi.stubGlobal("$app", { name: "poc-files", stage });
  vi.stubGlobal("$dev", dev);
  vi.stubGlobal("$output", settled);
  vi.stubGlobal("$resolve", settled);
  vi.stubGlobal(
    "$interpolate",
    (parts: TemplateStringsArray, ...values: unknown[]) =>
      String.raw({ raw: parts }, ...values.map(String)),
  );

  const { declareStorage } = await import("./storage");
  const { declareScanResults } = await import("./scan-results");
  const { declareHourlyJob } = await import("./hourly-job");
  const network = dev ? undefined : { privateSubnets: [], securityGroups: [] };
  const linked = {} as sst.Linkable<object>;
  const maintenance = {
    permissions: [{ actions: ["ssm:GetParameter"], resources: ["switch"] }],
    environment: {},
  } as unknown as Parameters<typeof declareScanResults>[0]["maintenance"];
  const storage = declareStorage("https://files.example");
  const server = declareScanResults({
    storage,
    database: linked,
    fga: linked,
    bus: linked,
    network,
    maintenance,
  });
  declareHourlyJob({
    retentionDatabase: dev ? undefined : linked,
    database: linked,
    fga: linked,
    bus: linked,
    storage,
    network,
    maintenance,
  });

  const get = (name: string) => {
    const found = declared.get(name);
    if (!found) throw new Error(`${name} isn't declared on ${stage}`);
    return found;
  };
  return {
    names: [...declared.keys()],
    types: [...declared.values()].map(({ type }) => type),
    get,
    args: (name: string) => plain<Declared["args"]>(get(name).args),
    /** A policy that's declared as JSON. */
    policy: (name: string, field = "policy") =>
      JSON.parse(String(get(name).args[field])) as Policy,
    server,
    access: plain<Record<string, Grant[]>>(storage.deployed?.access ?? {}),
  };
}

interface Grant {
  actions: string[];
  resources: string[];
}
interface Statement {
  Sid: string;
  Effect: string;
  Principal?: unknown;
  Action: string | string[];
  Resource: string | string[];
  Condition?: unknown;
}
interface Policy {
  Statement: Statement[];
}

const statement = (policy: Policy, sid: string) =>
  policy.Statement.find(({ Sid }) => Sid === sid);

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.stubEnv("FILES_SCANNER", "");
});

const bucketArn = (stage: string) => `arn:aws:s3:::${stage}-FilesBucket`;
const keyArn = `arn:aws:kms:${region}:${account}:key/FilesKey`;
const scannerArn = `arn:aws:iam::${account}:role/FilesScannerRole`;

describe("a personal stage", () => {
  it("has the local container's link, and nothing of AWS", async () => {
    const dev = await declareOn("johnny", true);

    expect(dev.names).toEqual(["Storage", "FilesStorage"]);
    expect(dev.types.filter((type) => /aws/.test(type))).toEqual([]);
    expect(dev.args("FilesStorage").properties.endpoint).toMatch(/localhost/);
    expect(dev.server).toBeUndefined();
  });
});

describe("what each deployed stage declares", () => {
  const everywhere = [
    "aws.cloudwatch.EventRule FilesScanResultsRule",
    "aws.cloudwatch.EventTarget FilesScanResultsTarget",
    "aws.guardduty.MalwareProtectionPlan FilesMalwareProtection",
    "aws.iam.Role FilesScannerRole",
    "aws.iam.RolePolicy FilesScannerRolePolicy",
    "aws.kms.Key FilesKey",
    "aws.lambda.EventSourceMapping FilesScanResultsEventSourceMapping",
    "aws.s3.Bucket FilesBucket",
    "aws.s3.BucketCorsConfiguration FilesBucketCors",
    "aws.s3.BucketLifecycleConfiguration FilesBucketLifecycle",
    "aws.s3.BucketPolicy FilesBucketPolicy",
    "aws.s3.BucketPublicAccessBlock FilesBucketPublicAccess",
    "aws.s3.BucketServerSideEncryptionConfiguration FilesBucketEncryption",
    "aws.sqs.QueuePolicy FilesFailedScanResultsPolicy",
    "aws.sqs.QueuePolicy FilesScanResultsPolicy",
    "sst.Linkable FilesStorage",
    "sst.Linkable FilesStorageCheck",
    "sst.aws.CronV2 FilesHourlyJob",
    "sst.aws.Function FilesScanResultsSubscriber",
    "sst.aws.Queue FilesFailedScanResults",
    "sst.aws.Queue FilesScanResults",
  ];
  const onProduction = [
    "aws.cloudtrail.Trail FilesTrail",
    "aws.s3.Bucket FilesTrailLogs",
    "aws.s3.BucketLifecycleConfiguration FilesTrailLogsLifecycle",
    "aws.s3.BucketObjectLockConfiguration FilesTrailLogsLock",
    "aws.s3.BucketPolicy FilesTrailLogsPolicy",
    "aws.s3.BucketPublicAccessBlock FilesTrailLogsPublicAccess",
  ];

  // Everything here was approved by name: a new line needs the user's
  // go-ahead before it's built (the root CLAUDE.md).
  it.each([
    ["qa", everywhere],
    ["production", [...everywhere, ...onProduction].sort()],
  ])("is only what was approved, on %s", async (stage, expected) => {
    const { names, types } = await declareOn(stage);

    expect(names.map((name, i) => `${types[i]} ${name}`).sort()).toEqual(
      expected,
    );
  });
});

describe("the bucket", () => {
  it("is private, encrypted with the stage's key, and emptied after 95 days", async () => {
    const qa = await declareOn("qa");

    expect(qa.args("FilesBucketPublicAccess")).toEqual({
      bucket: "qa-FilesBucket",
      blockPublicAcls: true,
      blockPublicPolicy: true,
      ignorePublicAcls: true,
      restrictPublicBuckets: true,
    });
    expect(qa.args("FilesBucketEncryption").rules).toEqual([
      {
        applyServerSideEncryptionByDefault: {
          sseAlgorithm: "aws:kms",
          kmsMasterKeyId: keyArn,
        },
        bucketKeyEnabled: false,
      },
    ]);
    expect(qa.args("FilesBucketLifecycle").rules).toEqual([
      expect.objectContaining({
        status: "Enabled",
        filter: { prefix: "" },
        expiration: { days: 95 },
      }),
    ]);
  });

  it("takes uploads from Files' own pages alone", async () => {
    const qa = await declareOn("qa");

    expect(qa.args("FilesBucketCors").corsRules).toEqual([
      {
        allowedOrigins: ["https://files.example"],
        allowedMethods: ["PUT"],
        allowedHeaders: [
          "content-type",
          "x-amz-checksum-sha256",
          "if-none-match",
        ],
      },
    ]);
  });

  it.each(["qa", "production"])(
    "has no versioning or Object Lock, on %s",
    async (stage) => {
      const { args, names } = await declareOn(stage);

      expect(Object.keys(args("FilesBucket")).sort()).toEqual([
        "bucketPrefix",
        "forceDestroy",
      ]);
      expect(names.filter((name) => /version/i.test(name))).toEqual([]);
    },
  );

  it("goes with its stage, but on production stays with its key and all that guards it", async () => {
    const guarded = [
      "FilesKey",
      "FilesBucket",
      "FilesBucketPublicAccess",
      "FilesBucketEncryption",
      "FilesBucketCors",
      "FilesBucketLifecycle",
      "FilesBucketPolicy",
    ];
    const qa = await declareOn("qa");
    const production = await declareOn("production");

    expect(qa.args("FilesBucket").forceDestroy).toBe(true);
    expect(production.args("FilesBucket").forceDestroy).toBe(false);
    for (const name of guarded) {
      expect(qa.get(name).options.retainOnDelete, name).toBe(false);
      expect(production.get(name).options.retainOnDelete, name).toBe(true);
    }
  });
});

describe("the bucket's policy", () => {
  it.each(["qa", "production"])(
    "refuses what isn't HTTPS, clean, or GuardDuty's to tag, on %s",
    async (stage) => {
      const policy = (await declareOn(stage)).policy("FilesBucketPolicy");
      const bucket = bucketArn(stage);

      expect(policy.Statement.map(({ Sid }) => Sid)).toEqual([
        "HttpsOnly",
        "CleanFilesOnly",
        "OnlyTheScannerTags",
      ]);
      // It gives nobody anything.
      for (const { Effect, Principal } of policy.Statement) {
        expect([Effect, Principal]).toEqual(["Deny", "*"]);
      }
      expect(statement(policy, "HttpsOnly")).toMatchObject({
        Action: "s3:*",
        Resource: [bucket, `${bucket}/*`],
        Condition: { Bool: { "aws:SecureTransport": "false" } },
      });
      expect(statement(policy, "CleanFilesOnly")).toMatchObject({
        Action: ["s3:GetObject", "s3:GetObjectVersion"],
        Resource: `${bucket}/*`,
      });
      expect(statement(policy, "CleanFilesOnly")?.Condition).toEqual({
        StringNotEquals: {
          "s3:ExistingObjectTag/GuardDutyMalwareScanStatus": "NO_THREATS_FOUND",
        },
        ArnNotEquals: { "aws:PrincipalArn": scannerArn },
      });
      expect(statement(policy, "OnlyTheScannerTags")).toMatchObject({
        Action: ["s3:PutObjectTagging", "s3:PutObjectVersionTagging"],
        Resource: `${bucket}/*`,
      });
      expect(statement(policy, "OnlyTheScannerTags")?.Condition).toEqual({
        ArnNotEquals: { "aws:PrincipalArn": scannerArn },
      });
    },
  );

  it("lets nobody in by what they call themselves", async () => {
    const qa = await declareOn("qa");

    expect(String(qa.get("FilesBucketPolicy").args.policy)).not.toMatch(
      /UserAgent/i,
    );
  });
});

describe("the scanner", () => {
  it("is GuardDuty's alone, and tags what it scans", async () => {
    const qa = await declareOn("qa");

    expect(qa.policy("FilesScannerRole", "assumeRolePolicy").Statement).toEqual(
      [
        {
          Effect: "Allow",
          Principal: {
            Service: "malware-protection-plan.guardduty.amazonaws.com",
          },
          Action: "sts:AssumeRole",
        },
      ],
    );
    expect(qa.args("FilesMalwareProtection")).toEqual({
      role: scannerArn,
      protectedResource: { s3Bucket: { bucketName: "qa-FilesBucket" } },
      actions: [{ taggings: [{ status: "ENABLED" }] }],
    });
  });

  it("reaches this bucket, its key and GuardDuty's own rules alone", async () => {
    const { Statement } = (await declareOn("qa")).policy(
      "FilesScannerRolePolicy",
    );
    const bucket = bucketArn("qa");

    expect([...new Set(Statement.map(({ Resource }) => Resource))]).toEqual([
      `arn:aws:events:${region}:${account}:rule/DO-NOT-DELETE-AmazonGuardDutyMalwareProtectionS3*`,
      `${bucket}/*`,
      bucket,
      `${bucket}/malware-protection-resource-validation-object`,
      keyArn,
    ]);
    expect(Statement.flatMap(({ Action }) => Action).sort()).toEqual([
      "events:DeleteRule",
      "events:DescribeRule",
      "events:ListTargetsByRule",
      "events:PutRule",
      "events:PutTargets",
      "events:RemoveTargets",
      "kms:Decrypt",
      "kms:GenerateDataKey",
      "s3:GetBucketNotification",
      "s3:GetObject",
      "s3:GetObjectTagging",
      "s3:ListBucket",
      "s3:PutBucketNotification",
      "s3:PutObject",
      "s3:PutObjectTagging",
    ]);
  });
});

describe("with FILES_SCANNER=off", () => {
  beforeEach(() => {
    vi.stubEnv("FILES_SCANNER", "off");
  });

  it("leaves out GuardDuty's plan alone, and still refuses an untagged file to everyone", async () => {
    const off = await declareOn("qa");
    vi.stubEnv("FILES_SCANNER", "");
    const on = await declareOn("qa");

    expect(on.names.filter((name) => !off.names.includes(name))).toEqual([
      "FilesMalwareProtection",
    ]);
    expect(off.policy("FilesBucketPolicy")).toEqual(
      on.policy("FilesBucketPolicy"),
    );
    expect(off.args("FilesStorageCheck").properties.planId).toBe("");
  });

  it("stops production's deploy", async () => {
    await expect(declareOn("production")).rejects.toThrow(/FILES_SCANNER/);
  });
});

describe("what each Lambda may do", () => {
  const files = `${bucketArn("qa")}/*`;
  const grants = (given: Grant[]) =>
    given.flatMap(({ actions, resources }) =>
      actions.map((action) => `${action} ${resources.join()}`),
    );

  it("is what it needs in storage, and never every action", async () => {
    const { access } = await declareOn("qa");

    expect(grants(access.server!)).toEqual([
      `s3:ListBucket ${bucketArn("qa")}`,
      `s3:PutObject ${files}`,
      `s3:GetObject ${files}`,
      `s3:DeleteObject ${files}`,
      `kms:GenerateDataKey ${keyArn}`,
      `kms:Decrypt ${keyArn}`,
    ]);
  });

  it("lets the scan results be read, checked and acted on", async () => {
    const qa = await declareOn("qa");
    const queue = `arn:aws:sqs:${region}:${account}:FilesScanResults`;

    expect(
      grants(qa.args("FilesScanResultsSubscriber").permissions as Grant[]),
    ).toEqual([
      "ssm:GetParameter switch",
      `s3:GetObject ${files}`,
      `s3:DeleteObject ${files}`,
      `kms:Decrypt ${keyArn}`,
      `sqs:ChangeMessageVisibility ${queue}`,
      `sqs:DeleteMessage ${queue}`,
      `sqs:GetQueueAttributes ${queue}`,
      `sqs:ReceiveMessage ${queue}`,
      `sqs:SendMessage ${queue}`,
      "guardduty:SendObjectMalwareScan *",
    ]);
    expect(grants(plain<Grant[]>(qa.server!.permissions))).toEqual([
      `sqs:SendMessage ${queue}`,
    ]);
  });

  it("never lets the hourly job read a file", async () => {
    const qa = await declareOn("qa");
    const { permissions } = qa.args("FilesHourlyJob").function as {
      permissions: Grant[];
    };

    expect(grants(permissions)).toEqual([
      "ssm:GetParameter switch",
      `s3:ListBucket ${bucketArn("qa")}`,
      `s3:DeleteObject ${files}`,
    ]);
  });
});

describe("the scan results", () => {
  it.each(["qa", "production"])(
    "are heard on the default bus, about %s's own bucket alone",
    async (stage) => {
      const { args, policy } = await declareOn(stage);
      const rule = args("FilesScanResultsRule");

      expect(rule.eventBusName).toBeUndefined();
      expect(policy("FilesScanResultsRule", "eventPattern")).toEqual({
        source: ["aws.guardduty"],
        "detail-type": ["GuardDuty Malware Protection Object Scan Result"],
        detail: { s3ObjectDetails: { bucketName: [`${stage}-FilesBucket`] } },
      });
    },
  );

  it("reach the queue from this rule alone, as they came", async () => {
    const qa = await declareOn("qa");

    const target = qa.args("FilesScanResultsTarget");
    expect(Object.keys(target).sort()).toEqual([
      "arn",
      "deadLetterConfig",
      "rule",
    ]);
    for (const queue of ["FilesScanResults", "FilesFailedScanResults"]) {
      expect(qa.policy(`${queue}Policy`).Statement).toEqual([
        {
          Sid: "FromTheRule",
          Effect: "Allow",
          Principal: { Service: "events.amazonaws.com" },
          Action: "sqs:SendMessage",
          Resource: `arn:aws:sqs:${region}:${account}:${queue}`,
          Condition: {
            ArnEquals: {
              "aws:SourceArn": `arn:aws:events:${region}:${account}:rule/FilesScanResultsRule`,
            },
          },
        },
      ]);
    }
  });

  it("are taken one at a time, by a run that outlasts Files' own check", async () => {
    const qa = await declareOn("qa");
    const { ownCheckLimit } =
      await import("../app/data/scan-results.server.ts");
    const minutes = (given: unknown) => {
      const [, count] = /^(\d+) minutes$/.exec(String(given)) ?? [];
      return Number(count);
    };
    const timeout = minutes(qa.args("FilesScanResultsSubscriber").timeout);

    expect(timeout * 60_000).toBeGreaterThan(2 * ownCheckLimit);
    expect(
      minutes(qa.args("FilesScanResults").visibilityTimeout),
    ).toBeGreaterThanOrEqual(6 * timeout);
    expect(qa.args("FilesScanResultsEventSourceMapping")).toMatchObject({
      batchSize: 1,
      functionResponseTypes: ["ReportBatchItemFailures"],
    });
  });
});

describe("production's trail", () => {
  it("records every request for a file in Files' bucket, and nothing else", async () => {
    const production = await declareOn("production");

    expect(production.args("FilesTrail").advancedEventSelectors).toEqual([
      {
        name: "Every request for a file",
        fieldSelectors: [
          { field: "eventCategory", equals: ["Data"] },
          { field: "resources.type", equals: ["AWS::S3::Object"] },
          {
            field: "resources.ARN",
            startsWiths: [`${bucketArn("production")}/`],
          },
        ],
      },
    ]);
  });

  it("keeps its logs a year, where nobody can delete them early", async () => {
    const production = await declareOn("production");

    expect(production.args("FilesTrailLogs")).toMatchObject({
      objectLockEnabled: true,
      forceDestroy: false,
    });
    expect(production.args("FilesTrailLogsLock").rule).toEqual({
      defaultRetention: { mode: "COMPLIANCE", days: 365 },
    });
    for (const name of production.names.filter((each) =>
      each.startsWith("FilesTrailLogs"),
    )) {
      expect(production.get(name).options.retainOnDelete, name).toBe(true);
    }
  });

  it("has a log bucket only the trail writes to, over HTTPS", async () => {
    const production = await declareOn("production");
    const logs = "arn:aws:s3:::production-FilesTrailLogs";
    const from = {
      "aws:SourceArn": `arn:aws:cloudtrail:${region}:${account}:trail/${production.args("FilesTrail").name}`,
    };
    const { Statement } = production.policy("FilesTrailLogsPolicy");

    expect(Statement.map(({ Sid }) => Sid)).toEqual([
      "HttpsOnly",
      "AWSCloudTrailAclCheck20150319",
      "AWSCloudTrailWrite20150319",
    ]);
    expect(Statement[1]).toEqual({
      Sid: "AWSCloudTrailAclCheck20150319",
      Effect: "Allow",
      Principal: { Service: "cloudtrail.amazonaws.com" },
      Action: "s3:GetBucketAcl",
      Resource: logs,
      Condition: { StringEquals: from },
    });
    expect(Statement[2]).toMatchObject({
      Effect: "Allow",
      Principal: { Service: "cloudtrail.amazonaws.com" },
      Action: "s3:PutObject",
      Resource: `${logs}/AWSLogs/${account}/*`,
      Condition: {
        StringEquals: { "s3:x-amz-acl": "bucket-owner-full-control", ...from },
      },
    });
  });
});

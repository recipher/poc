// `FilesStorage`, where Files keeps its files (ADR 0112): on a deployed stage
// a private S3 bucket that GuardDuty scans, encrypted with a KMS key of the
// stage's own, and on production a trail of who reads it (`infra/trail.ts`).
// Under `sst dev`, and so in Isolation, a bucket in the local RustFS
// container (`storage/compose.yaml`), with no AWS resource behind it.
import {
  backstopDays,
  corsRules,
  deployedBucketPolicy,
} from "../storage/bucket";
import { devBucket, localStorageLink } from "../storage/constants";
import { scannerPolicy, scannerTrust, storageAccess } from "./storage-access";
import { declareTrail } from "./trail";

/** What `declareStorage()` gives whatever uses the files. */
export type FilesStorage = ReturnType<typeof declareStorage>;

/**
 * Files' storage. `origin` is Files' own, whose pages alone may upload.
 *
 * `link` is `FilesStorage`, and grants nothing: `deployed.access` holds what
 * each Lambda is to be given. `deployed` is `undefined` under `sst dev`.
 */
export function declareStorage(origin: string) {
  if ($dev) return { link: declareLocalStorage(), deployed: undefined };

  const deployed = declareBucket(origin);
  return {
    link: new sst.Linkable("FilesStorage", {
      properties: {
        bucket: deployed.bucket,
        region: aws.getRegionOutput({}).region,
      },
    }),
    deployed,
  };
}

/**
 * Brings Files' own storage container up and makes its bucket, then the link
 * to it. The container keeps running after `sst dev` exits, for tests and
 * Isolation.
 */
function declareLocalStorage() {
  new sst.x.DevCommand("Storage", {
    dev: { autostart: true, command: "npm run storage:up", title: "Storage" },
  });
  return new sst.Linkable("FilesStorage", {
    properties: localStorageLink(devBucket),
  });
}

/**
 * A deployed stage's bucket, its key and its scanner. Not SST's `Bucket`,
 * which opens CORS to every origin and is linked with every S3 action.
 *
 * It has no versioning, Object Lock or backup, so that a deleted file is
 * gone. Production keeps the bucket, all that guards it and its key if the
 * stage is removed. Any other stage's goes with it, files included.
 */
function declareBucket(origin: string) {
  const production = $app.stage === "production";
  const scanned = process.env.FILES_SCANNER !== "off";
  if (production && !scanned) {
    throw new Error(
      "Production's files are always scanned: unset FILES_SCANNER",
    );
  }
  const kept = { retainOnDelete: production };
  const prefix = `${$app.name}-${$app.stage}`;

  // Its policy is KMS's default, which leaves who may use it to IAM:
  // https://docs.aws.amazon.com/kms/latest/developerguide/key-policy-default.html
  const key = new aws.kms.Key(
    "FilesKey",
    {
      description: `${prefix} files`,
      deletionWindowInDays: 30,
      tags: { Name: `${prefix}-files` },
    },
    kept,
  );

  const bucket = new aws.s3.Bucket(
    "FilesBucket",
    { bucketPrefix: `${prefix}-files-`, forceDestroy: !production },
    kept,
  );

  const publicAccess = new aws.s3.BucketPublicAccessBlock(
    "FilesBucketPublicAccess",
    {
      bucket: bucket.bucket,
      blockPublicAcls: true,
      blockPublicPolicy: true,
      ignorePublicAcls: true,
      restrictPublicBuckets: true,
    },
    kept,
  );

  // No bucket key: S3 would go on using one for a while after the KMS key is
  // disabled, which has to cut every file off:
  // https://docs.aws.amazon.com/AmazonS3/latest/userguide/bucket-key.html
  const encryption = new aws.s3.BucketServerSideEncryptionConfiguration(
    "FilesBucketEncryption",
    {
      bucket: bucket.bucket,
      rules: [
        {
          applyServerSideEncryptionByDefault: {
            sseAlgorithm: "aws:kms",
            kmsMasterKeyId: key.arn,
          },
          bucketKeyEnabled: false,
        },
      ],
    },
    kept,
  );

  const cors = new aws.s3.BucketCorsConfiguration(
    "FilesBucketCors",
    {
      bucket: bucket.bucket,
      corsRules: corsRules(origin).map((rule) => ({
        allowedOrigins: rule.AllowedOrigins,
        allowedMethods: rule.AllowedMethods,
        allowedHeaders: rule.AllowedHeaders,
      })),
    },
    kept,
  );

  const lifecycle = new aws.s3.BucketLifecycleConfiguration(
    "FilesBucketLifecycle",
    {
      bucket: bucket.bucket,
      rules: [
        {
          id: "backstop",
          status: "Enabled",
          filter: { prefix: "" },
          expiration: { days: backstopDays },
          abortIncompleteMultipartUpload: { daysAfterInitiation: 1 },
        },
      ],
    },
    kept,
  );

  // GuardDuty's, to scan this bucket alone.
  const scannerRole = new aws.iam.Role("FilesScannerRole", {
    namePrefix: `${prefix}-scanner-`,
    assumeRolePolicy: JSON.stringify(scannerTrust),
  });
  const scannerRolePolicy = new aws.iam.RolePolicy("FilesScannerRolePolicy", {
    role: scannerRole.name,
    policy: $resolve([
      bucket.arn,
      key.arn,
      aws.getRegionOutput({}).region,
      aws.getCallerIdentityOutput({}).accountId,
    ]).apply(([bucketArn, keyArn, region, accountId]) =>
      JSON.stringify(scannerPolicy({ bucketArn, keyArn, region, accountId })),
    ),
  });

  const policy = new aws.s3.BucketPolicy(
    "FilesBucketPolicy",
    {
      bucket: bucket.bucket,
      policy: $resolve([bucket.arn, scannerRole.arn]).apply(
        ([bucketArn, scannerRoleArn]) =>
          JSON.stringify(deployedBucketPolicy(bucketArn, scannerRoleArn)),
      ),
    },
    { ...kept, dependsOn: [publicAccess] },
  );

  // GuardDuty tries the role on the bucket as the plan is made. Without one,
  // nothing is tagged clean, so the policy refuses every file to everyone.
  const plan = scanned
    ? new aws.guardduty.MalwareProtectionPlan(
        "FilesMalwareProtection",
        {
          role: scannerRole.arn,
          protectedResource: { s3Bucket: { bucketName: bucket.bucket } },
          actions: [{ taggings: [{ status: "ENABLED" }] }],
        },
        { dependsOn: [scannerRolePolicy, policy, encryption] },
      )
    : undefined;

  if (production) declareTrail(bucket.arn);

  return {
    /** Its name, once all that guards it is there, the scanner included. */
    bucket: $resolve([
      bucket.bucket,
      policy.id,
      encryption.id,
      cors.id,
      lifecycle.id,
      plan?.id,
    ]).apply(([name]) => name),
    keyArn: key.arn,
    /** Empty when `FILES_SCANNER` is off. */
    planId: plan?.id ?? "",
    access: $resolve([bucket.arn, key.arn]).apply(([bucketArn, keyArn]) =>
      storageAccess({ bucketArn, keyArn }),
    ),
  };
}

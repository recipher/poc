// `FilesTrail`, on production alone: CloudTrail's record of every request for
// a file in Files' bucket, which shows whoever reads one with AWS credentials
// instead of through Files (ADR 0114). Its logs hold network addresses and
// random file keys, and no names or contents.
import { httpsOnly } from "../storage/bucket";
import { trailLogStatements } from "./storage-access";

/** How long each log is locked, and so kept, in days. */
const logDays = 365;

/**
 * The trail of the object events of the bucket `filesBucketArn`, and the
 * bucket its logs go to. **Nobody can empty that bucket early**, us and AWS's
 * root user included: each log is locked in compliance mode as it arrives.
 *
 * Removing the stage leaves the log bucket and what guards it.
 */
export function declareTrail(filesBucketArn: $util.Input<string>) {
  const kept = { retainOnDelete: true };
  const prefix = `${$app.name}-${$app.stage}`;
  const trailName = `${prefix}-files`;

  const logs = new aws.s3.Bucket(
    "FilesTrailLogs",
    {
      bucketPrefix: `${prefix}-trail-`,
      // Turns versioning on, which a lock needs.
      objectLockEnabled: true,
      forceDestroy: false,
    },
    kept,
  );

  const publicAccess = new aws.s3.BucketPublicAccessBlock(
    "FilesTrailLogsPublicAccess",
    {
      bucket: logs.bucket,
      blockPublicAcls: true,
      blockPublicPolicy: true,
      ignorePublicAcls: true,
      restrictPublicBuckets: true,
    },
    kept,
  );

  const lock = new aws.s3.BucketObjectLockConfiguration(
    "FilesTrailLogsLock",
    {
      bucket: logs.bucket,
      rule: { defaultRetention: { mode: "COMPLIANCE", days: logDays } },
    },
    kept,
  );

  // Deletes each log once its lock ends: S3 first hides it, then deletes the
  // hidden version a day later, then what hid it.
  new aws.s3.BucketLifecycleConfiguration(
    "FilesTrailLogsLifecycle",
    {
      bucket: logs.bucket,
      rules: [
        {
          id: "after-the-lock",
          status: "Enabled",
          filter: { prefix: "" },
          expiration: { days: logDays },
          noncurrentVersionExpiration: { noncurrentDays: 1 },
        },
        {
          id: "delete-markers",
          status: "Enabled",
          filter: { prefix: "" },
          expiration: { expiredObjectDeleteMarker: true },
        },
      ],
    },
    { ...kept, dependsOn: [lock] },
  );

  // Made from the trail's name, as the policy that names it comes first.
  const policy = new aws.s3.BucketPolicy(
    "FilesTrailLogsPolicy",
    {
      bucket: logs.bucket,
      policy: $resolve([
        logs.arn,
        aws.getRegionOutput({}).region,
        aws.getCallerIdentityOutput({}).accountId,
      ]).apply(([bucketArn, region, accountId]) =>
        JSON.stringify({
          Version: "2012-10-17",
          Statement: [
            httpsOnly(bucketArn),
            ...trailLogStatements({
              bucketArn,
              trailArn: `arn:aws:cloudtrail:${region}:${accountId}:trail/${trailName}`,
              accountId,
            }),
          ],
        }),
      ),
    },
    { ...kept, dependsOn: [publicAccess] },
  );

  new aws.cloudtrail.Trail(
    "FilesTrail",
    {
      name: trailName,
      s3BucketName: logs.bucket,
      enableLogFileValidation: true,
      includeGlobalServiceEvents: false,
      isMultiRegionTrail: false,
      advancedEventSelectors: [
        {
          name: "Every request for a file",
          fieldSelectors: [
            { field: "eventCategory", equals: ["Data"] },
            { field: "resources.type", equals: ["AWS::S3::Object"] },
            {
              field: "resources.ARN",
              startsWiths: [$interpolate`${filesBucketArn}/`],
            },
          ],
        },
      ],
    },
    { dependsOn: [policy, lock] },
  );
}

// Who may do what with Files' bucket and its key (ADR 0112): GuardDuty's
// role, what each of Files' own Lambdas is given, never every S3 action, and
// CloudTrail. Free of SST's globals, so its test can import it.

/** This stage's bucket and key, by ARN. */
export interface StorageArns {
  bucketArn: string;
  keyArn: string;
}

/** Lets GuardDuty's Malware Protection plans take the scanner's role. */
export const scannerTrust = {
  Version: "2012-10-17",
  Statement: [
    {
      Effect: "Allow",
      Principal: { Service: "malware-protection-plan.guardduty.amazonaws.com" },
      Action: "sts:AssumeRole",
    },
  ],
};

/**
 * What GuardDuty may do as the scanner's role: AWS's own template, statement
 * for statement, but for the actions on versions, as the bucket has none.
 * https://docs.aws.amazon.com/guardduty/latest/ug/malware-protection-s3-iam-policy-prerequisite.html
 */
export function scannerPolicy({
  bucketArn,
  keyArn,
  region,
  accountId,
}: StorageArns & { region: string; accountId: string }) {
  const managedRules = `arn:aws:events:${region}:${accountId}:rule/DO-NOT-DELETE-AmazonGuardDutyMalwareProtectionS3*`;
  return {
    Version: "2012-10-17",
    Statement: [
      {
        Sid: "AllowManagedRuleToSendS3EventsToGuardDuty",
        Effect: "Allow",
        Action: [
          "events:PutRule",
          "events:DeleteRule",
          "events:PutTargets",
          "events:RemoveTargets",
        ],
        Resource: managedRules,
        Condition: {
          StringLike: {
            "events:ManagedBy":
              "malware-protection-plan.guardduty.amazonaws.com",
          },
        },
      },
      {
        Sid: "AllowGuardDutyToMonitorEventBridgeManagedRule",
        Effect: "Allow",
        Action: ["events:DescribeRule", "events:ListTargetsByRule"],
        Resource: managedRules,
      },
      {
        Sid: "AllowPostScanTag",
        Effect: "Allow",
        Action: ["s3:PutObjectTagging", "s3:GetObjectTagging"],
        Resource: `${bucketArn}/*`,
      },
      {
        Sid: "AllowEnableS3EventBridgeEvents",
        Effect: "Allow",
        Action: ["s3:PutBucketNotification", "s3:GetBucketNotification"],
        Resource: bucketArn,
      },
      {
        Sid: "AllowPutValidationObject",
        Effect: "Allow",
        Action: "s3:PutObject",
        Resource: `${bucketArn}/malware-protection-resource-validation-object`,
      },
      {
        Sid: "AllowCheckBucketOwnership",
        Effect: "Allow",
        Action: "s3:ListBucket",
        Resource: bucketArn,
      },
      {
        Sid: "AllowMalwareScan",
        Effect: "Allow",
        Action: "s3:GetObject",
        Resource: `${bucketArn}/*`,
      },
      {
        Sid: "AllowDecryptForMalwareScan",
        Effect: "Allow",
        Action: ["kms:GenerateDataKey", "kms:Decrypt"],
        Resource: keyArn,
        Condition: {
          StringLike: { "kms:ViaService": `s3.${region}.amazonaws.com` },
        },
      },
    ],
  };
}

/** What each of Files' Lambdas may do in storage, as SST's `permissions`. */
export const storageAccess = ({ bucketArn, keyArn }: StorageArns) => ({
  /**
   * Files' server: a link does what its signer may, so it uploads and
   * downloads as well as finding what has arrived and deleting what's
   * recalled. S3 asks for both of the key's actions to upload:
   * https://docs.aws.amazon.com/AmazonS3/latest/API/API_PutObject.html
   */
  server: [
    { actions: ["s3:ListBucket"], resources: [bucketArn] },
    {
      actions: ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
      resources: [`${bucketArn}/*`],
    },
    { actions: ["kms:GenerateDataKey", "kms:Decrypt"], resources: [keyArn] },
  ],
  /** `FilesScanResultsSubscriber`: reads what's clean, deletes what's Refused. */
  scanResults: [
    {
      actions: ["s3:GetObject", "s3:DeleteObject"],
      resources: [`${bucketArn}/*`],
    },
    { actions: ["kms:Decrypt"], resources: [keyArn] },
  ],
  /** `FilesHourlyJob`: finds and deletes, and never reads one. */
  hourlyJob: [
    { actions: ["s3:ListBucket"], resources: [bucketArn] },
    { actions: ["s3:DeleteObject"], resources: [`${bucketArn}/*`] },
  ],
});

/**
 * What lets the trail `trailArn`, and no other, write to its log bucket:
 * https://docs.aws.amazon.com/awscloudtrail/latest/userguide/create-s3-bucket-policy-for-cloudtrail.html
 */
export const trailLogStatements = ({
  bucketArn,
  trailArn,
  accountId,
}: {
  bucketArn: string;
  trailArn: string;
  accountId: string;
}) => [
  {
    Sid: "AWSCloudTrailAclCheck20150319",
    Effect: "Allow",
    Principal: { Service: "cloudtrail.amazonaws.com" },
    Action: "s3:GetBucketAcl",
    Resource: bucketArn,
    Condition: { StringEquals: { "aws:SourceArn": trailArn } },
  },
  {
    Sid: "AWSCloudTrailWrite20150319",
    Effect: "Allow",
    Principal: { Service: "cloudtrail.amazonaws.com" },
    Action: "s3:PutObject",
    Resource: `${bucketArn}/AWSLogs/${accountId}/*`,
    Condition: {
      StringEquals: {
        "s3:x-amz-acl": "bucket-owner-full-control",
        "aws:SourceArn": trailArn,
      },
    },
  },
];

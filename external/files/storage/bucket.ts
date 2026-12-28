// The rules of the bucket Files keeps its files in (ADR 0112): S3's on a
// deployed stage, and the local container's. Imports nothing, as `infra/`
// reads it too.

/**
 * CORS for a bucket: only Files' own pages, at `origin`, may PUT to it, with
 * the headers an upload's link fixes. Downloads need none, since a page
 * opens a link and never reads it.
 */
export const corsRules = (origin: string) => [
  {
    AllowedOrigins: [origin],
    AllowedMethods: ["PUT"],
    AllowedHeaders: ["content-type", "x-amz-checksum-sha256", "if-none-match"],
  },
];

const statusTag = "GuardDutyMalwareScanStatus";
const cleanStatus = "NO_THREATS_FOUND";

/**
 * How many days S3 keeps a file at most, should the hourly job fail: longer
 * than any File kind is kept, so it never takes one early (ADR 0113).
 */
export const backstopDays = 95;

/**
 * Refuses everyone, whatever their own permissions, any request to the bucket
 * `bucketArn` that isn't over HTTPS.
 */
export const httpsOnly = (bucketArn: string) => ({
  Sid: "HttpsOnly",
  Effect: "Deny",
  Principal: "*",
  Action: "s3:*",
  Resource: [bucketArn, `${bucketArn}/*`],
  Condition: { Bool: { "aws:SecureTransport": "false" } },
});

/**
 * The policy of a deployed stage's bucket. Only GuardDuty, as the role
 * `scannerRoleArn`, reads a file it hasn't tagged clean, and only it tags a
 * file at all, which is stricter than AWS's own example and leaves no way to
 * copy a tag in:
 * https://docs.aws.amazon.com/guardduty/latest/ug/tag-based-access-s3-malware-protection.html
 *
 * It names the role by `aws:PrincipalArn`, which IAM advises over the
 * example's `NotPrincipal`. A request with no such key, or a file with no such
 * tag, counts as not equal, and so is refused.
 */
export const deployedBucketPolicy = (
  bucketArn: string,
  scannerRoleArn: string,
) => {
  const notTheScanner = {
    ArnNotEquals: { "aws:PrincipalArn": scannerRoleArn },
  };
  return {
    Version: "2012-10-17",
    Statement: [
      httpsOnly(bucketArn),
      {
        Sid: "CleanFilesOnly",
        Effect: "Deny",
        Principal: "*",
        // Asking for a version by name, even `null`, is an action of its own.
        Action: ["s3:GetObject", "s3:GetObjectVersion"],
        Resource: `${bucketArn}/*`,
        Condition: {
          StringNotEquals: {
            [`s3:ExistingObjectTag/${statusTag}`]: cleanStatus,
          },
          ...notTheScanner,
        },
      },
      {
        Sid: "OnlyTheScannerTags",
        Effect: "Deny",
        Principal: "*",
        // An upload that brings its own tags needs the first of these too.
        Action: ["s3:PutObjectTagging", "s3:PutObjectVersionTagging"],
        Resource: `${bucketArn}/*`,
        Condition: notTheScanner,
      },
    ],
  };
};

/**
 * The policy of `bucket` in the local container: nobody reads a file GuardDuty hasn't tagged clean.
 * S3 counts asking for a file's details (HEAD) as reading it, so whether an
 * upload has arrived is asked of the bucket's list instead.
 *
 * `scannerUserAgent` lets the local stand-in scanner read what it scans, by
 * what it calls itself. Anyone can call themselves that, so a deployed bucket
 * is never given it.
 */
export const cleanFilesOnly = (bucket: string, scannerUserAgent?: string) => ({
  Version: "2012-10-17",
  Statement: [
    {
      Sid: "CleanFilesOnly",
      Effect: "Deny",
      Principal: "*",
      Action: "s3:GetObject",
      Resource: `arn:aws:s3:::${bucket}/*`,
      Condition: {
        StringNotEquals: {
          [`s3:ExistingObjectTag/${statusTag}`]: cleanStatus,
        },
        ...(scannerUserAgent
          ? { StringNotLike: { "aws:UserAgent": `*${scannerUserAgent}*` } }
          : {}),
      },
    },
  ],
});

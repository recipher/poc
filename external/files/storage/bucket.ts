// The rules of the bucket Files keeps its files in (ADR 0112), as the local
// container's buckets are given them.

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

/**
 * The policy of `bucket`: nobody reads a file GuardDuty hasn't tagged clean.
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
          "s3:ExistingObjectTag/GuardDutyMalwareScanStatus": "NO_THREATS_FOUND",
        },
        ...(scannerUserAgent
          ? { StringNotLike: { "aws:UserAgent": `*${scannerUserAgent}*` } }
          : {}),
      },
    },
  ],
});

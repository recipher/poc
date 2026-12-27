# Uploading, storing and downloading sensitive files with S3

Research for [#1294](https://github.com/recipher/poc/issues/1294), part of the map [#1290](https://github.com/recipher/poc/issues/1290). It feeds the storage design in [#1298](https://github.com/recipher/poc/issues/1298), which makes the choice. Researched 2026-12-27 against AWS's docs and price lists, the HTML standard, the source of `sst` 4.17.2 (the version every lockfile here pins) and the AWS SDK for JavaScript.

**Tested offline** marks what I got by signing URLs with `@aws-sdk/client-s3`, `s3-request-presigner` and `s3-presigned-post` 3.1197.0 and made-up credentials. It shows what gets signed, not how S3 answers. **Inferred** marks my own reasoning. Nothing here was run against AWS.

## Summary

- **The App's server can't carry these files as it stands.** Lambda takes at most 6 MB a request, about 4.5 MB of file once base64-encoded. It can stream back up to 200 MB, but at 2 MB/s after the first 6 MB. The browser has to talk to S3 directly, or files have to be cut into chunks (§1).
- **A presigned URL is a reusable bearer token.** S3 has no single-use option, for uploads or downloads. An upload can be made write-once with `If-None-Match: *`. A download can only be made short-lived (§2).
- **Size, type and checksum can all be fixed at signing**, by a presigned PUT (exact values) or a presigned POST (a size range). The type is only what the browser claims: S3 doesn't look inside the file (§2).
- **100 MB is where AWS starts recommending multipart**, not a limit. One PUT takes up to 5 GB. Multipart loses the whole-file SHA-256 (§3).
- **Everything is encrypted already, with SSE-S3, for free.** SSE-KMS adds a second permission to check and a way to cut off every file at once, for about $1 a month per key version plus requests (§4).
- **Versioning works against deletion.** With it on, deleting or expiring a file only hides it until another rule removes the old version. Object Lock goes further: in compliance mode nobody can erase a file early (§5).
- **CloudTrail records the role that signed the URL, not the person**, unless each URL is signed by its own role session. Neither CloudTrail nor S3 records a URL being issued, so the App has to (§6).
- **SST's `Bucket` has defaults to override for this use:** CORS open to every origin, a link that grants `s3:*`, and `forceDestroy`, which deletes every file when the stage is removed. It has no options for encryption, Object Lock, logging or expiring old versions, though its `transform` and raw Pulumi resources cover them (§8).

## 1. Direct to S3, or through the App's server

An App's server is an `sst.aws.React` Lambda behind CloudFront, in the platform's private subnets ([ADR 0026](../adr/0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md)).

| Limit                       | Through the server                                                                                                                                                                                                                                      | Direct to S3                                                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Upload size                 | 6 MB a request ([Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)). Binary bodies arrive [base64-encoded](https://docs.aws.amazon.com/lambda/latest/dg/urls-invocation.html), so about 4.5 MB of file (inferred) | [5 GB](https://docs.aws.amazon.com/AmazonS3/latest/userguide/checking-object-integrity-upload.html) in one PUT                                             |
| Download size               | 6 MB buffered, [200 MB streamed](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)                                                                                                                                               | The whole object                                                                                                                                           |
| Download speed              | Uncapped for 6 MB, then [2 MB/s](https://docs.aws.amazon.com/lambda/latest/dg/configuration-response-streaming.html): about 47 s for 100 MB (inferred)                                                                                                  | The user's connection                                                                                                                                      |
| Time                        | SST's default server timeout is [20 s](https://github.com/anomalyco/sst/blob/v4.17.2/platform/src/components/aws/ssr-site.ts), and the existing Apps set 30 s, so a slow 100 MB download would be cut off (inferred)                                    | S3 checks expiry [when the request starts](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html), so a running download finishes |
| Checking who may have it    | On every request, so access can be withdrawn at once                                                                                                                                                                                                    | Only when the URL is signed. The URL then works for anyone until it expires                                                                                |
| Recording who downloaded it | In the request itself                                                                                                                                                                                                                                   | Issuing in the App, use in CloudTrail, joined afterwards (§6)                                                                                              |
| Response headers            | Any                                                                                                                                                                                                                                                     | Only the [six S3 lets a request override](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetObject.html) (§7)                                         |

**One conflict to test.** SST's React server [always streams](https://github.com/anomalyco/sst/blob/v4.17.2/platform/src/components/aws/react.ts) through a function URL. AWS says "Lambda function URLs do not support response streaming [within a VPC environment](https://docs.aws.amazon.com/lambda/latest/dg/configuration-response-streaming.html)". The Apps' servers are attached to a VPC. I couldn't tell from the docs whether that sentence covers them or only callers inside the VPC. If it covers them, proxied downloads may be held to the 6 MB buffered limit.

**A middle way** is a stable App URL which checks access, records the download and redirects to a URL signed for a few seconds. The person never keeps a long-lived link, but the redirect target is still a bearer token while it lasts (inferred).

**CloudFront signed URLs** are a third route, in front of a private bucket through [origin access control](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html). They [expire on a date](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-signed-urls.html) too, and let us set any response header. They add a signing key to look after, and files would pass through edge locations outside `eu-west-2`, which bears on the map's rule that files stay there (inferred).

**The network.** Signing is a [local calculation](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) and calls nothing. The server's own calls to S3 (checking an upload arrived, deleting a file) would go out through the shared NAT. An S3 gateway endpoint avoids that at [no charge](https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html). `infra/vpc.ts` has one for DynamoDB but not S3.

**Cost in `eu-west-2`** ([S3](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/eu-west-2/index.csv) and [data transfer](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSDataTransfer/current/eu-west-2/index.csv) price lists): storage $0.024 per GB a month, PUTs $0.0053 per 1,000, GETs $0.0042 per 10,000, and $0.09 per GB downloaded after a free 100 GB a month across the account. A 100 MB download costs about $0.009.

## 2. How far a presigned URL can be limited

"Presigned URLs are [bearer tokens](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) that grant access to those who possess them." They come as a **PUT** or **GET** with the signature in the query string, or as a **POST** of an HTML form with a signed [policy](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sigv4-HTTPPOSTConstructPolicy.html).

| Limit         | Presigned PUT                                                                                            | Presigned POST                                                                                                                           | GET                                   |
| ------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Expiry        | 1 s to [7 days](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sigv4-query-string-auth.html) | The policy's `expiration`                                                                                                                | As PUT                                |
| Size          | Exact, by signing `Content-Length`                                                                       | A range: `content-length-range`                                                                                                          | –                                     |
| Declared type | Exact, by signing `Content-Type`                                                                         | Exact, or `starts-with`                                                                                                                  | Overridden by `response-content-type` |
| Checksum      | Exact, by signing `x-amz-checksum-sha256`                                                                | [`Content-MD5`](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/RESTObjectPOST.html), or an exact match on an `x-amz-*` field | S3 can return the stored one          |
| Key           | Fixed                                                                                                    | Fixed or a prefix                                                                                                                        | Fixed, and one version by `versionId` |
| Used once     | Nearly: `If-None-Match: *`                                                                               | No equivalent documented                                                                                                                 | No                                    |

**Expiry**

- A URL also dies [with the credentials that signed it](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html), whichever comes first. A Lambda signs with its role's temporary credentials, so it can't promise a long expiry. AWS gives no figure for Lambda.
- A bucket policy can cap every URL's age with [`s3:signatureAge`](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/bucket-policy-s3-sigv4-conditions.html), so a coding mistake can't issue a week-long link. AWS says less than [60 seconds isn't practical](https://docs.aws.amazon.com/prescriptive-guidance/latest/presigned-url-best-practices/additional-guardrails.html).
- A dropped download [can't resume](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) once the URL has expired.
- One URL can't be revoked alone. Withdrawing the signing role's permission, or revoking its sessions, [kills all of its URLs](https://docs.aws.amazon.com/prescriptive-guidance/latest/presigned-url-best-practices/faq.html). Deleting the object or tagging it against a [deny on the tag](https://docs.aws.amazon.com/AmazonS3/latest/userguide/tagging-and-policies.html) stops URLs for that file (inferred: permissions are [checked at request time](https://docs.aws.amazon.com/prescriptive-guidance/latest/presigned-url-best-practices/foundational-best-practices.html)).

**Single use**

- "Presigned requests [don't provide a single-use feature](https://docs.aws.amazon.com/prescriptive-guidance/latest/presigned-url-best-practices/faq.html)."
- An upload URL reused before it expires [replaces the file](https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html), including after it has been scanned (inferred). [`If-None-Match: *`](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html) makes S3 refuse with 412 if the key already exists. It stops protecting once the object is deleted, so keys shouldn't be reused (inferred).
- A bucket policy can [require that header](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes-enforce.html), but then `CopyObject` into the same prefix fails. That matters if clean files are copied out of quarantine: the copy needs another prefix or bucket.

**Size and type**

- The App learns the size and type from the browser before signing, so it can refuse a file that's too big and then sign the exact number.
- Neither check reads the content. A renamed `.exe` declared as `application/pdf` passes (inferred). Checking the real type needs something to read the file after upload.

**What the JavaScript SDK does by default (tested offline)**

- `ContentLength` and `IfNoneMatch` are signed when given. `ContentType` is **silently left unsigned** unless `signableHeaders` includes `content-type`.
- `ChecksumSHA256` is moved into the query string. The SDK's [README](https://github.com/aws/aws-sdk-js-v3/blob/main/packages/s3-request-presigner/README.md) says to list it in `unhoistableHeaders` to force the browser to send it.
- With no checksum given, the PUT URL carries `x-amz-checksum-crc32=AAAAAA==`, the checksum of an **empty** body. Setting `requestChecksumCalculation: "WHEN_REQUIRED"` or passing a real checksum removes it. Whether S3 then rejects a real file needs a live test. The default came with SDK [3.729.0](https://github.com/aws/aws-sdk-js-v3/issues/6810).

**Leaks.** URLs end up in [proxy and client logs](https://docs.aws.amazon.com/prescriptive-guidance/latest/presigned-url-best-practices/logging-interactions.html). The key is in the URL too, so a file name or a person's name shouldn't be in it (inferred).

## 3. Multipart, and what changes above 100 MB

- **Limits:** up to 10,000 parts of 5 MiB to 5 GiB, the last any size, and objects up to [48.8 TiB](https://docs.aws.amazon.com/AmazonS3/latest/userguide/qfacts.html).
- **Advice:** AWS suggests it [from 100 MB](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html), for parallel uploads and so that a dropped connection repeats one part rather than the whole file. The second reason applies below 100 MB on a poor connection.
- **Work for the App:** the server starts the upload, signs one URL per part, and completes it with every part's `ETag`. The browser has to be able to read `ETag`, so CORS must expose it (§7). SST's default does.
- **Checksums:** S3 can check a whole multipart file only with a [CRC](https://docs.aws.amazon.com/AmazonS3/latest/userguide/checking-object-integrity-upload.html). SHA-256 becomes a checksum of the parts' checksums, so it no longer matches the file's own. A single PUT keeps a true SHA-256.
- **Size:** each part's `Content-Length` can be signed (tested offline), but nothing in S3 caps the total. The App has to add it up before completing (inferred).
- **Write-once:** `If-None-Match` goes on the [completing call](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html), which the server makes.
- **Leftovers:** an unfinished upload [never expires](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html) and is billed, and it holds part of a sensitive file. A lifecycle rule, [`AbortIncompleteMultipartUpload`](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpu-abort-incomplete-mpu-lifecycle-config.html), clears them after some days.

So above 100 MB: direct PUT still works to 5 GB, streaming through the server stops at 200 MB, and a file over 5 GB must be multipart.

## 4. SSE-S3 or SSE-KMS

|                        | SSE-S3                                                                                                                                                         | SSE-KMS with our own key                                                                                                                                                    |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Set-up                 | None: on for every new object [since January 2023](https://docs.aws.amazon.com/AmazonS3/latest/userguide/default-encryption-faq.html), and can't be turned off | A key and its policy, and bucket default encryption                                                                                                                         |
| Cost                   | [Free](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingServerSideEncryption.html)                                                                   | [$1 a month per key version, $0.03 per 10,000 requests](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/awskms/current/eu-west-2/index.csv)                         |
| Who can read           | Anyone with `s3:GetObject`                                                                                                                                     | They also need [`kms:Decrypt`](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingKMSEncryption.html). Uploads need `kms:GenerateDataKey`, and multipart needs both |
| Cutting off every file | No key to disable                                                                                                                                              | Disable the key, or [delete it](https://docs.aws.amazon.com/kms/latest/developerguide/deleting-keys.html) after a 7 to 30 day wait, which is irreversible                   |
| Evidence               | S3's own logs only                                                                                                                                             | Key use also appears in [CloudTrail](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingKMSEncryption.html)                                                         |

- Both encrypt at rest only. S3 decrypts for whoever holds a valid presigned URL, so **neither protects against a leaked link** (inferred).
- With KMS, the signing role needs the key permissions, and the URL must use [Signature Version 4](https://docs.aws.amazon.com/AmazonS3/latest/userguide/specifying-kms-encryption.html), which the SDK does. The malware scanner needs access to the key as well (inferred; [#1295](https://github.com/recipher/poc/issues/1295)).
- **S3 Bucket Keys** cut KMS requests by [up to 99%](https://docs.aws.amazon.com/AmazonS3/latest/userguide/bucket-key.html). In exchange, KMS's log names the bucket instead of the file and has fewer entries, and KMS doesn't check its key policy for each use. At our volumes the saving is small (inferred).
- The AWS managed key `aws/s3` gives less control: only a [customer managed key](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingKMSEncryption.html) lets us set its access rules or disable it.

## 5. Versioning, Object Lock and expiry

**Expiry rules** ([lifecycle](https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-expire-general-considerations.html))

- They select by prefix, tag or size, in **whole days**, [rounded up to the next midnight UTC](https://docs.aws.amazon.com/AmazonS3/latest/userguide/intro-lifecycle-rules.html).
- They count from the object's creation, not from an event such as "downloaded" or "exchange closed".
- Deletion is [asynchronous and may be late](https://docs.aws.amazon.com/AmazonS3/latest/userguide/troubleshoot-lifecycle.html), so a rule can't promise a deadline. If one matters, the App has to refuse expired files itself, or delete them itself (inferred).
- CloudTrail [doesn't record lifecycle deletions](https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-and-other-bucket-config.html) today. Server access logs do, on a best-effort basis, and an [`s3:LifecycleExpiration`](https://docs.aws.amazon.com/AmazonS3/latest/userguide/troubleshoot-lifecycle.html) notification can tell the App. CloudTrail starts recording them for trails with S3 data events on [18 January 2027](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/logging-data-events-with-cloudtrail.html), at the usual rate.

**Versioning**

- **For:** it undoes an overwrite or a mistaken delete.
- **Against:** a normal delete or expiry [only adds a delete marker](https://docs.aws.amazon.com/AmazonS3/latest/userguide/DeletingObjectVersions.html), and the file is still there. Real erasure means deleting every `versionId`, or a second rule, `NoncurrentVersionExpiration`, which keeps the file for at least another day. Write-once keys give much of the overwrite protection without it (inferred).
- If it's on, a download URL should name the `versionId` that was scanned (inferred).

**Object Lock** ([AWS](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html))

- It sets a **minimum** life, where our retention period is a maximum. It doesn't delete anything.
- It needs versioning, and once enabled on a bucket [neither can be turned off](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock-managing.html).
- **Compliance mode:** nobody, root included, can delete a version early. The only way is to close the AWS account. That looks incompatible with erasing a file on request (inferred; [#1296](https://github.com/recipher/poc/issues/1296)).
- **Governance mode:** those with `s3:BypassGovernanceRetention` can. SST's link grants `s3:*`, which includes it (inferred).
- **Legal hold:** no end date, put on and taken off per file. It would stop expiry during a dispute.
- It fits an audit log better than the files themselves (inferred).

## 6. Evidence of who downloaded what

|                 | The App's own record       | CloudTrail data events                                                                                                                      | S3 server access logs                                                                                                         |
| --------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Names the User  | Yes                        | [The signing role session](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)                                  | The same                                                                                                                      |
| Records         | The URL being issued       | S3 receiving the request, with time and IP address                                                                                          | The same, with the [bytes sent](https://docs.aws.amazon.com/AmazonS3/latest/userguide/LogFormat.html)                         |
| Completeness    | As good as our transaction | Usually within [5 minutes, not guaranteed](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/how-cloudtrail-works.html)            | [Best effort](https://docs.aws.amazon.com/AmazonS3/latest/userguide/ServerLogs.html): "not meant to be a complete accounting" |
| Tamper evidence | Ours to build              | [Signed hourly digests](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-log-file-validation-intro.html)               | None found                                                                                                                    |
| Cost            | A database row             | [$0.10 per 100,000 events](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSCloudTrail/current/eu-west-2/index.csv), plus storage | Storage only, when delivered to a bucket                                                                                      |

- **Data events are off by default** and [never appear in Event history](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cloudtrail-logging-s3-info.html). They need a trail, which can be [narrowed](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/filtering-data-events.html) to this bucket. I didn't check whether the account has one already.
- **AWS's recipe** for tying a use to a person is to [assume the signing role once per URL](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html), with an opaque user id in the session name, and record the issue before returning the URL. That costs an STS call per download and a separate signing role. With one shared session, matching is ambiguous if two people fetch the same file at about the same time.
- **It still isn't proof of the person.** The logs "identify the signer, not who later uses the URL". Nor does a logged `GetObject` prove the file arrived whole, and a resumed download can be several events (inferred).
- Server access logs can hold the URL's credential details, so the log bucket [needs restricting too](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html).
- Proxying through the server is the only route here where the check, the record and the transfer are one request (inferred).

## 7. The browser: CORS, and serving from an App's iframe

An App runs in a cross-origin iframe ([ADR 0001](../adr/0001-compose-apps-with-cross-origin-iframes.md)). S3 sees the **App's** origin, not the Shell's (inferred from how CORS works).

**CORS**

- A PUT from script needs a [rule](https://docs.aws.amazon.com/AmazonS3/latest/userguide/ManageCorsUsing.html) naming the App's origin, the method, every signed header sent (such as `content-type` and `x-amz-checksum-sha256`), and `ETag` as exposed for multipart.
- Each stage needs its own origin: the `qa` hostname, or `http://<label>.poc.localhost:<port>` under `sst dev`.
- A download by link or navigation needs no CORS. One read by script (`fetch`) does (inferred from the Fetch standard).
- CORS isn't access control: [policies still apply](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cors.html), and tools other than browsers ignore it.

**Downloading**

- Across origins, the `download` attribute [isn't enough](https://html.spec.whatwg.org/multipage/links.html#downloading-resources): the response must say `Content-Disposition: attachment`. S3 lets the signed URL [set it](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetObject.html), with the file name, along with `Content-Type` and `Cache-Control`. They're part of the signature, so the holder can't change them.
- Only a sandboxed iframe [blocks downloads](https://html.spec.whatwg.org/multipage/links.html#downloading-resources). The Shell's iframe (`packages/shell/app/routes/app-frame.tsx`) has no `sandbox` attribute, so nothing needs changing. If one is ever added, it will need `allow-downloads`.
- If a URL has expired, S3 answers with an XML error and no attachment header, which would **replace the App's page in its frame**. Opening it in a new tab, or signing just before use, avoids that (inferred; worth prototyping).

**Showing a file in the page**

- An uploaded HTML or SVG file shown inline can run script. From S3 it runs on the bucket's own origin, away from the App's cookies. From the App's server it would run on the **App's** origin (inferred). `s3.eu-west-2.amazonaws.com` is on the [Public Suffix List](https://publicsuffix.org/list/public_suffix_list.dat), so buckets are also separate sites from each other.
- S3 can't be told to send `X-Content-Type-Options: nosniff`, `Content-Security-Policy` or `Referrer-Policy`: they aren't among the [headers it can store](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingMetadata.html) or override. CloudFront or the App's server can.
- Always sending `attachment` with `application/octet-stream` avoids all of this, at the cost of no previews.

## 8. What SST 4.17.2's `Bucket` supports

From [`bucket.ts` at v4.17.2](https://github.com/anomalyco/sst/blob/v4.17.2/platform/src/components/aws/bucket.ts), which matches the copy installed here.

| Need                                                    | In `sst.aws.Bucket`                                                                                                                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Private bucket                                          | **Default.** Public access is blocked unless `access: "public"`                                                                                                                             |
| HTTPS only                                              | **Default** (`enforceHttps`)                                                                                                                                                                |
| CORS                                                    | **On for every origin, header and method by default.** Set `cors.allowOrigins`, `allowMethods` and `allowHeaders`                                                                           |
| Bucket policy                                           | `policy`, with conditions: enough for `s3:signatureAge`, `s3:if-none-match` and tag rules                                                                                                   |
| Versioning                                              | `versioning: true`                                                                                                                                                                          |
| Expiry                                                  | `lifecycle`, by prefix only, with `expiresIn` (days) or `expiresAt`                                                                                                                         |
| Expiry by tag, of old versions or of unfinished uploads | Not offered. Through `transform.lifecycle`                                                                                                                                                  |
| SSE-KMS, Object Lock settings, access logs              | Not offered. Pulumi's `aws.s3.BucketServerSideEncryptionConfiguration`, `BucketObjectLockConfiguration` and `BucketLogging`, with `transform.bucket` for `objectLockEnabled`                |
| CloudTrail, KMS keys                                    | No SST component. `aws.cloudtrail.Trail` and `aws.kms.Key`                                                                                                                                  |
| Hearing about uploads                                   | `notify()`, once per bucket, to functions, queues or topics. S3 delivers [at least once](https://docs.aws.amazon.com/AmazonS3/latest/userguide/EventNotifications.html), usually in seconds |

**Three traps**

1. **Linking grants `s3:*`** on the bucket and everything in it: deleting versions, bypassing governance locks and rewriting the bucket's own policy. A presigned URL can do whatever its signer can, so the grant matters. An `sst.Linkable` with `sst.aws.permission`, as `platformLinks()` uses, can grant only what's needed.
2. **`forceDestroy: true` is always set.** Off `production`, the External Apps use `removal: "remove"`, so `sst remove` deletes the bucket **and every file**. `transform.bucket` can turn it off.
3. **`access: "cloudfront"` lets in every CloudFront distribution**, not just ours: the statement has no `AWS:SourceArn` condition, which [AWS's example](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html) includes.

Under `sst dev` the bucket is a real one in AWS, one per stage (inferred: `Bucket` has no local stand-in). The e2e suite runs without AWS, so it would need a fake.

Each of these is a new AWS resource needing the user's go-ahead: the bucket, and any KMS key, trail and its log bucket, signing role, or S3 gateway endpoint.

## 9. Not confirmed

- Whether S3 rejects a real file sent to a URL carrying the SDK's empty-body checksum (§2).
- Whether an App's server in the VPC really streams past 6 MB (§1).
- How long a Lambda's credentials, and so its longest-lived URL, last (§2).
- Whether the AWS account already has a trail with S3 data events, or organisation policies on presigned URLs or KMS.
- How an expired URL, and a download, behave inside the Shell's iframe in each browser, Safari and iOS above all (§7).
- Whether `If-None-Match` works on a presigned POST. AWS lists only `PutObject`, `CompleteMultipartUpload` and `CopyObject`.

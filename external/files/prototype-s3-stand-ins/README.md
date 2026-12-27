# Which S3 stand-in does what ADR 0112 needs

A throwaway probe for [#1309](https://github.com/recipher/poc/issues/1309). It is never merged.

```sh
npm init -y && npm i @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
docker run -d --name s3probe -p 19001:9000 -e RUSTFS_ACCESS_KEY=testaccess -e RUSTFS_SECRET_KEY=testsecret123 rustfs/rustfs:1.0.0
node probe.mjs http://localhost:19001
```

Run on 2026-12-27 on an Arm Mac, against a fresh container each:

| Stand-in | Passed | Failed |
| --- | --- | --- |
| RustFS 1.0.0 | 16 of 16 | |
| SeaweedFS (`chrislusf/seaweedfs:latest`, `mini`) | 16 of 16 | |
| VersityGW (`versity/versitygw:latest`, posix) | 14 of 16 | The policy on `s3:ExistingObjectTag` ("invalid condition key"), so the tag was never set to read back |

The checks: create a bucket; refuse the wrong contents, size or type; accept a signed PUT; refuse a second write; return the size and SHA-256; serve a signed GET as an attachment; refuse an expired, tampered or unsigned read; CORS for one origin only; deny an untagged file and allow a clean one; read tags; list with dates; fail a deleted file's link.

Not checked: KMS, and anything about GuardDuty itself.

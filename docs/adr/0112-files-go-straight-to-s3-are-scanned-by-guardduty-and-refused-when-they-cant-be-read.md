# Files go straight to S3, are scanned by GuardDuty, and are refused when they can't be read

Status: Proposed

An App's server takes about 4.5 MB per upload, and the files in a **Transfer** may be 100 MB each. All of them are treated as sensitive personal data. So **the browser sends files straight to S3 and fetches them from it, GuardDuty Malware Protection for S3 scans each one, and a file nobody can look inside is Refused, not let through with a warning.**

**Uploading happens on Send.** Files signs one PUT per file, fixing its size, type and SHA-256, with `If-None-Match: *` so that it writes once and a scanned file can't be replaced. The key is random and names nobody. The Transfer is made, as **Checking**, only when the server finds every file in the bucket. Until then the uploads belong to no Transfer, and an hourly job deletes those abandoned, once they're a day old.

**Downloading asks the App first.** The page asks the App's server, which checks access, records the **Download**, and answers with a link S3 honours for 60 seconds, or with why not. That link is a bearer token, which S3 can't make single-use, so it is never displayed, logged or kept, and goes only to the page that asked.

**The page then opens the link in a hidden frame.** A file is saved and never loads as a page, so a frame that does load one holds S3's error, and the App says that the file couldn't be downloaded. S3's error never replaces the App in the Shell's frame. Prototyped in Chrome's, Firefox's and Safari's engines, and by hand in Safari and on an iPhone.

**A file is only ever saved, never displayed.** Every link is signed to answer with `Content-Disposition: attachment` and the type `application/octet-stream`, whatever the file's format, and its holder can't change either. So nothing uploaded can run in the browser, even if it got past both checks. The file keeps its name and extension. Files has no previews.

**Two locks keep a file unread until it's clean.** The bucket's policy denies reading any file GuardDuty hasn't tagged `NO_THREATS_FOUND`, to everyone but GuardDuty, and only GuardDuty may tag a file at all. The App signs a link only while the Transfer is **Available**.

**A clean scan isn't enough.** GuardDuty tries common passwords, and says it can't detect a password on every format, so Files then reads each file itself. It refuses one with a password, one whose contents don't match its type, and a ZIP that lists a program, script or macro-enabled file. It reads only the headers that say so, within limits, and refuses a file it can't parse safely.

**No answer is a refusal.** AWS publishes no scan time, and a result may never come. A failed scan, or 15 minutes' silence, asks for one more. A Transfer still Checking 30 minutes after it was sent is Refused, and a later answer is ignored. Delayed messages on the queue of scan results do the timing, so nothing polls the database and it can still pause.

**A deleted file is gone.** The bucket has no versioning, Object Lock or backup, since a hidden copy would outlive its retention period and survive an erasure. Files isn't the system of record. Every file of a Refused Transfer is deleted at once, infected or not.

**Files are encrypted with a KMS key of our own**, one per stage. Reading then needs a second permission, and disabling the key cuts off every file.

## Considered Options

- **Through the App's server, in chunks**: the check, the record and the transfer would be one request, but Lambda streams at 2 MB/s after the first 6 MB, and may not stream at all from the VPC.
- **ClamAV, run by us**: it answers in the same call and runs the same in Docker, but costs $26 to $39 a month per stage always on, is ours to patch and keep up, and leaves blocking to our code alone.
- **An outside scanning API**: sends the files to another processor.
- **Letting password-protected files through, marked "not scanned"**: payroll staff often set passwords, but so does anyone hiding malware from a scanner.
- **A quarantine bucket, copying clean files to a second**: the tag policy gives the same protection without the copy.
- **Redirecting to the link**: in the App's own frame, S3's error replaces the App. In a new tab, it leaves raw XML there, and some browsers leave a blank tab after a download that worked. In a hidden frame it works, but the App can't tell someone that they're signed out.
- **The page fetching the file from S3 and then saving it**: it would see every failure and show progress, but holds up to 100 MB in memory and saves nothing until the end.
- **Previewing files in the browser**: leaves fewer copies behind, on a shared computer above all. But browsers reliably show only PDF, JPEG, PNG and plain text of the formats allowed, so people would still download the rest. S3 can't send `nosniff` or a `Content-Security-Policy`, so it would need CloudFront or a viewer of our own, and a preview discloses as much as a download does.
- **Uploading as files are picked**: feels faster, but leaves sensitive files behind whenever someone gives up.
- **A real bucket and GuardDuty under `sst dev`**, as Events use the stage's real Bus: closer to production, but every personal stage would pay for and clean up its own, wait on real scans, and couldn't make one fail or stay silent.
- **Other stand-ins for S3**: SeaweedFS passed the same checks, with an image three times the size. VersityGW rejects a policy on a tag. S3Mock has no policies and doesn't check signed links.
- **S3's own encryption, SSE-S3**: free, but with no second permission and no way to cut every file off.

## Consequences

- A scan starts as a file arrives, so it often ends before its Transfer is made. Files keeps each answer by the file's key, whether or not a Transfer has it.
- Making a Transfer **Available** needs FGA to say who can open it ([0115](./0115-a-misdelivery-hides-the-transfer-from-whoever-got-it-and-files-supplies-only-the-evidence-of-a-breach.md)). If FGA is silent until the 30 minutes are up, the Transfer is Refused though its files were clean.
- A PDF that opens without its password, but limits printing or editing with one, is refused too: telling the two apart would mean decrypting it.
- Senders must remove passwords first. The send form says so, and spots what it can before uploading.
- S3 counts asking for a file's details as reading it, so the policy refuses that too until the file is tagged clean. The server finds what has arrived in the bucket's list, which gives a file's size but not its type or checksum. So each link comes with a receipt of what it was signed for, sealed by Files, which the page hands back on Send.
- The sender keeps the page open while files upload, but not while they're Checking.
- A Transfer stays Checking for at least 2 minutes, however fast its scan ([0115](./0115-a-misdelivery-hides-the-transfer-from-whoever-got-it-and-files-supplies-only-the-evidence-of-a-breach.md)).
- A download link leaked within its 60 seconds works for whoever holds it.
- The page knows that a download began, never that it finished. It also may not learn that S3 couldn't be reached, that the connection dropped, or that the person dismissed iOS's prompt. So it says "Your download should have started. If it hasn't, try again", and each try is another Download.
- The Shell's frame has no `sandbox` attribute. If it's ever given one, it needs `allow-downloads`.
- S3 names only the role that signed a link, so the App's record is the only one of who downloaded.
- GuardDuty's results arrive on the account's default EventBridge bus, not the platform's, and every stage shares it, so each stage's rule matches its own bucket.
- **No personal stage has a bucket, key or scanner.** `sst dev`, Isolation, tests and the e2e suite use RustFS, in a container of Files' own, which checks signed links, checksums and CORS and enforces the policy on GuardDuty's tag. So the AWS parts first run on `qa`.
- **A stand-in scanner answers for GuardDuty** everywhere but `npm test`, calling Files' real handler with the message GuardDuty would send. It goes by a file's contents, since GuardDuty never sees its name. It also holds the delayed checks, with shorter times, which a deployed stage never takes.
- Only `qa` proves GuardDuty's scan times, the password-protected formats it spots, its second scan, the policy as AWS applies it, KMS and the rule on the default bus. A script run by hand checks them, and a short list is checked in a browser, before Files is first released and whenever its storage or scanning changes. Production's CloudTrail is checked at launch.
- SST's `Bucket` opens CORS to every origin, grants `s3:*` when linked, and lets `sst remove` delete its files. The first two are narrowed on every stage and the third turned off on production. Other stages must never hold real files.

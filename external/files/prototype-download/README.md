# PROTOTYPE: downloading a file inside the Shell's frame (#1308)

Throwaway, never merged. A Shell page framing Files on another origin, and a stand-in for S3 on another site that answers with S3's own statuses and XML errors. No real files, no AWS.

- `node server.mjs`, then http://localhost:4800
- iPhone on the same network: `LAN=1 S3_HOST=<mac's IP, an IPv6 one in brackets> node server.mjs`, then `http://<mac's name>.local:4800`. Connections from outside the Mac's own networks are dropped.
- `node run.mjs chromium|firefox|webkit`: every way × every case, about a minute. The three can run at once. Results are in `results/`.

Playwright's WebKit isn't Safari: its handling of downloads is its own, so Safari and iOS Safari are checked by hand.

## Verdict

D: ask the App first, then open the link in a hidden frame. By hand, Safari and an iPhone behaved as hoped. On the iPhone, a dismissed prompt and an unreachable S3 both leave "Download started" on the page. The answer is on #1308 and in ADR 0112.

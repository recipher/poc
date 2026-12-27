# PROTOTYPE: downloading a file inside the Shell's frame (#1308)

Throwaway, never merged. A Shell page framing Files on another origin, and a stand-in for S3 on another site that answers with S3's own statuses and XML errors. No real files, no AWS.

- `node server.mjs`, then http://localhost:4800
- iPhone on the same Wi-Fi: `LAN=1 S3_HOST=<mac's name>.local node server.mjs`, then `http://<mac's IP>:4800`
- `node run.mjs chromium|firefox|webkit`: every way × every case, about a minute. The three can run at once. Results are in `results/`.

Playwright's WebKit isn't Safari: its handling of downloads is its own, so Safari and iOS Safari are checked by hand.

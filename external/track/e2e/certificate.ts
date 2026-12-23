// Makes the stub's self-signed certificate for `localhost`, before
// `playwright test`, with `@poc/stub`'s `ensureCertificate`: Playwright
// starts its web servers before any global setup, and they need the file to
// trust the stub (`NODE_EXTRA_CA_CERTS`). Runs under `tsx`.

import { ensureCertificate } from "@poc/stub/certificate";

import { certificateDir, certificateFile, keyFile } from "./config.ts";

const made = await ensureCertificate(certificateDir);
if (made.certificateFile !== certificateFile || made.keyFile !== keyFile) {
  throw new Error(
    "e2e/config.ts names the certificate's files differently from @poc/stub",
  );
}

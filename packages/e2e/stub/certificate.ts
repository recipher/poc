// Makes the stub's self-signed certificate for `localhost`, before
// `playwright test`, with `@poc/stub`'s `ensureCertificate`: Playwright
// starts its web servers before any global setup, and they need the file to
// trust the stub (`NODE_EXTRA_CA_CERTS`).

import { ensureCertificate } from "@poc/stub/certificate";

import { certificateDir } from "./config.ts";

await ensureCertificate(certificateDir);

// Makes the stub's self-signed certificate for `localhost`, before
// `playwright test`: Playwright starts its web servers before any global
// setup, and they need the file to trust the stub (`NODE_EXTRA_CA_CERTS`).

import { X509Certificate } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { generate } from "selfsigned";

import { certificateDir, certificateFile, keyFile } from "./config.ts";

/** Whether there's a certificate that's good for at least another day. */
function haveCertificate() {
  if (!existsSync(certificateFile) || !existsSync(keyFile)) return false;
  const { validTo } = new X509Certificate(readFileSync(certificateFile));
  return new Date(validTo).getTime() > Date.now() + 24 * 60 * 60 * 1000;
}

// Kept between runs, since servers left up by an earlier run use it.
if (!haveCertificate()) {
  const pems = await generate([{ name: "commonName", value: "localhost" }], {
    keySize: 2048,
    algorithm: "sha256",
    extensions: [
      { name: "basicConstraints", cA: true },
      {
        name: "subjectAltName",
        altNames: [
          { type: 2, value: "localhost" },
          { type: 7, ip: "127.0.0.1" },
        ],
      },
    ],
  });
  mkdirSync(certificateDir, { recursive: true });
  writeFileSync(certificateFile, pems.cert);
  writeFileSync(keyFile, pems.private);
}

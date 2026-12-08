// The stub's self-signed certificate for `localhost`, made before the suite
// starts: Playwright starts its web servers before any global setup, and
// they need the file to trust the stub (`NODE_EXTRA_CA_CERTS`).

import { X509Certificate } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { generate } from "selfsigned";

/** The certificate's files in `dir`. */
export function certificateFiles(dir: string) {
  return {
    certificateFile: join(dir, "cert.pem"),
    keyFile: join(dir, "key.pem"),
  };
}

/** Whether there's a certificate that's good for at least another day. */
function haveCertificate({
  certificateFile,
  keyFile,
}: ReturnType<typeof certificateFiles>) {
  if (!existsSync(certificateFile) || !existsSync(keyFile)) return false;
  const { validTo } = new X509Certificate(readFileSync(certificateFile));
  return new Date(validTo).getTime() > Date.now() + 24 * 60 * 60 * 1000;
}

/**
 * Makes the certificate in `dir` (git-ignore it), unless one there is good
 * for another day: it's kept between runs, since servers left up by an
 * earlier run trust it.
 */
export async function ensureCertificate(dir: string) {
  const files = certificateFiles(dir);
  if (haveCertificate(files)) return files;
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
  mkdirSync(dir, { recursive: true });
  writeFileSync(files.certificateFile, pems.cert);
  writeFileSync(files.keyFile, pems.private);
  return files;
}

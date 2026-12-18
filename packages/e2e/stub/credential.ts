// The suite's signing key for the credential (ADR 0091): the Shell signs
// each tool call's with the private half, and Worker checks it against the
// public half, as on a stage, where the deploy makes the pair.

import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { certificateDir } from "./config.ts";

const privateKeyFile = join(certificateDir, "credential-key.pem");
const publicKeyFile = join(certificateDir, "credential-public.pem");

/**
 * The key pair, as PEM (PKCS8 and SPKI), made on first use in the
 * certificate's git-ignored folder and kept between runs, since servers
 * left up by an earlier run hold it.
 */
function keyPair() {
  if (!existsSync(privateKeyFile) || !existsSync(publicKeyFile)) {
    const { privateKey, publicKey } = generateKeyPairSync("ec", {
      namedCurve: "P-256",
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    mkdirSync(certificateDir, { recursive: true });
    writeFileSync(privateKeyFile, privateKey, { mode: 0o600 });
    writeFileSync(publicKeyFile, publicKey);
  }
  return {
    privateKey: readFileSync(privateKeyFile, "utf8"),
    publicKey: readFileSync(publicKeyFile, "utf8"),
  };
}

/**
 * What an App's sign-in takes to check a credential (`@poc/auth`'s
 * `credentialOptions`), for one built without links, the stand-in Time:
 * the stage it accepts them for, and the public keys as the SSM parameter
 * holds them, a JSON string holding a list.
 */
export function appCredential() {
  return {
    stage: "e2e",
    credential: { publicKeys: JSON.stringify([keyPair().publicKey]) },
  };
}

/** Stands in for SST's own `App` link: the stage a credential is addressed to. */
const stage = {
  SST_RESOURCE_App: JSON.stringify({
    name: "poc",
    stage: appCredential().stage,
  }),
};

/** The Shell's `CredentialSigner` link, with the stage it signs for. */
export function credentialSignerLink(): Record<string, string> {
  return {
    ...stage,
    SST_RESOURCE_CredentialSigner: JSON.stringify({
      privateKey: keyPair().privateKey,
      type: "sst.sst.Linkable",
    }),
  };
}

/** An App's `Credential` link, with the stage it accepts credentials for. */
export function credentialLink(): Record<string, string> {
  return {
    ...stage,
    SST_RESOURCE_Credential: JSON.stringify({
      ...appCredential().credential,
      type: "sst.sst.Linkable",
    }),
  };
}

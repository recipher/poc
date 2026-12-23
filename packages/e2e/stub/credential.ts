// The suite's signing keys for the credential: the Shell signs each tool
// call's with one (ADR 0091) and the MCP gateway with another (ADR 0101), and
// Worker and Account check it against their public halves, as on a stage,
// where the deploy makes the pairs.

import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { certificateDir, gatewayAuth } from "./config.ts";

/**
 * The key pair `name`, as PEM (PKCS8 and SPKI), made on first use in the
 * certificate's git-ignored folder and kept between runs, since servers
 * left up by an earlier run hold it.
 */
function keyPair(name: "credential" | "gateway-credential") {
  const privateKeyFile = join(certificateDir, `${name}-key.pem`);
  const publicKeyFile = join(certificateDir, `${name}-public.pem`);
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
    credential: {
      publicKeys: JSON.stringify([keyPair("credential").publicKey]),
    },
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
      privateKey: keyPair("credential").privateKey,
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

/** The gateway's own links to swap a token and sign with, and its stage. */
export function gatewayCredentialSignerLinks(): Record<string, string> {
  return {
    ...stage,
    SST_RESOURCE_GatewayAuth: JSON.stringify({
      ...gatewayAuth,
      type: "sst.sst.Linkable",
    }),
    SST_RESOURCE_GatewayCredentialSigner: JSON.stringify({
      privateKey: keyPair("gateway-credential").privateKey,
      type: "sst.sst.Linkable",
    }),
  };
}

/** An App's `GatewayCredential` link: what it checks the gateway's by. */
export function gatewayCredentialLink(): Record<string, string> {
  const { audience, clientId } = gatewayAuth;
  return {
    SST_RESOURCE_GatewayCredential: JSON.stringify({
      publicKeys: JSON.stringify([keyPair("gateway-credential").publicKey]),
      audience,
      clientId,
      type: "sst.sst.Linkable",
    }),
  };
}

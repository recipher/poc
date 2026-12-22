// THROWAWAY: the token swap trial (ADR 0101). What setup.ts and server.ts share.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

/** The one permission a User consents to. */
export const scope = "tools:read";
/** The stand-in for the Apps' tool endpoints: only a name, never fetched. */
export const toolsAudience = "https://token-swap-trial.invalid/tools";
export const emailClaim = "https://token-swap-trial.invalid/email";
export const protocolClaim = "https://token-swap-trial.invalid/protocol";

/** What `up` made and changed, saved after each step so `down` can undo it. */
export type State = {
  issuer: string;
  /** The gateway API's identifier: exactly the URL entered in Claude. */
  gatewayAudience: string;
  gatewayApiId?: string;
  toolsApiId?: string;
  gatewayClient?: { id: string; secret: string };
  claudeClients: { url: string; id: string; imported: boolean }[];
  actionId?: string;
  /** Tenant settings `up` changed, with the value each had before. */
  tenantBefore?: Record<string, unknown>;
  connectionPromoted?: string;
};

const file = new URL(".trial-state.json", import.meta.url);

export function readState(): State | undefined {
  return existsSync(file)
    ? (JSON.parse(readFileSync(file, "utf8")) as State)
    : undefined;
}

/** Holds a client secret, so only its owner may read it. Gitignored. */
export function writeState(state: State) {
  writeFileSync(file, JSON.stringify(state, null, 2), { mode: 0o600 });
}

// `@poc/fga`: the asker (ADR 0036). Server-only.

export {
  administratorCheck,
  type AskOptions,
  type Asker,
  type CheckClient,
  FgaUnavailable,
  fgaAsker,
  maxChecks,
  timeoutMs,
} from "./asker.ts";
export { clientCredentials, type FgaLink, fgaClient } from "./client.ts";
export { type GatedApp, gatedApps, platform, userObject } from "./model.ts";

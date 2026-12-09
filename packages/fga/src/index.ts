// `@poc/fga`: the asker (ADR 0036). Server-only.

export {
  administratorCheck,
  appsVisibleTo,
  type AskOptions,
  type Asker,
  type CheckClient,
  FgaUnavailable,
  fgaAsker,
  maxChecks,
  type Question,
  timeoutMs,
  unavailableAsker,
} from "./asker.ts";
export { clientCredentials, type FgaLink, fgaClient } from "./client.ts";
export { type GatedApp, gatedApps, platform, userObject } from "./model.ts";

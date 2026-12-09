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
export {
  type ClientOptions,
  clientCredentials,
  type FgaLink,
  type FgaReader,
  fgaReader,
  type FgaReaderLink,
  fgaReaderLink,
  type FgaWriteClient,
  fgaWriteClient,
  type FgaWriterLink,
  fgaWriterLink,
} from "./client.ts";
export { type GatedApp, gatedApps, platform, userObject } from "./model.ts";

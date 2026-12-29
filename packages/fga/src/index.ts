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
  fgaLinkNames,
  type FgaReader,
  fgaReader,
  type FgaReaderLink,
  fgaReaderLink,
  type FgaWriteClient,
  fgaWriteClient,
  type FgaWriterLink,
  fgaWriterLink,
} from "./client.ts";
export {
  type CachedList,
  type ListCache,
  listExpiryMs,
  type ListKey,
  type Viewable,
} from "./lists.ts";
export {
  administratorTuple,
  canViewLegalEntities,
  externalAgentTuple,
  type Gated,
  gated,
  type GatedApp,
  gatedApps,
  type GatedUnmigratedApplication,
  gatedUnmigratedApplications,
  knownUserObject,
  type Place,
  platform,
  recordCoverage,
  teamCoverage,
  type Tuple,
  userObject,
} from "./model.ts";
export {
  fgaUserLister,
  type ListUsersClient,
  unavailableUserLister,
  type UserLister,
} from "./users.ts";
export {
  higherConsistency,
  ignoreConflicts,
  type ReadFilter,
  type ReadPage,
  readEveryTuple,
  type TupleClients,
  type TupleReadClient,
  type TupleWriteClient,
} from "./tuples.ts";

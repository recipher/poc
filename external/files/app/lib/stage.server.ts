import { Resource } from "sst";

/**
 * Whether real files may be sent on this stage: production alone. A server
 * that can't tell which stage it's on says no.
 */
export const takesRealFiles = (): boolean =>
  "App" in Resource && Resource.App.stage === "production";

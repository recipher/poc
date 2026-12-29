import { Resource } from "sst";

export const takesRealFiles = (): boolean =>
  "App" in Resource && Resource.App.stage === "production";

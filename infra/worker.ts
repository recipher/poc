import { domain, platformUrl } from "./domain";

const platform = platformUrl();

export const worker = new sst.aws.React("Worker", {
  path: "packages/worker",
  domain: domain("worker"),
  environment: platform ? { PLATFORM_URL: platform } : {},
  // Matches the fixed port in packages/worker/vite.config.ts.
  dev: { url: "http://localhost:5175" },
});

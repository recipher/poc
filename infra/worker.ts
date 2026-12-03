import { domain, platformUrl } from "./domain";

const shell = platformUrl();

export const worker = new sst.aws.React("Worker", {
  path: "packages/worker",
  domain: domain("worker"),
  environment: shell ? { PLATFORM_URL: shell } : {},
  // Matches the fixed port in packages/worker/vite.config.ts.
  dev: { url: "http://localhost:5175" },
});

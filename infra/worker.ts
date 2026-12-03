import { domain } from "./domain";

export const worker = new sst.aws.React("Worker", {
  path: "packages/worker",
  domain: domain("worker"),
  // Matches the fixed port in packages/worker/vite.config.ts.
  dev: { url: "http://localhost:5175" },
});

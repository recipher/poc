import { authLinks } from "./auth";
import { domain, shellUrl } from "./domain";

const shell = shellUrl();

export const worker = new sst.aws.React("Worker", {
  path: "packages/worker",
  link: authLinks("worker"),
  domain: domain("worker"),
  environment: shell ? { SHELL_URL: shell } : {},
  // Matches the fixed port in packages/worker/vite.config.ts.
  dev: { url: "http://localhost:5175" },
});

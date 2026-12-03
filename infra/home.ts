import { authLinks } from "./auth";
import { domain, shellUrl } from "./domain";

const shell = shellUrl();

export const home = new sst.aws.React("Home", {
  path: "packages/home",
  link: authLinks("home"),
  domain: domain("home"),
  environment: shell ? { SHELL_URL: shell } : {},
  // Matches the fixed port in packages/home/vite.config.ts.
  dev: { url: "http://localhost:5174" },
});

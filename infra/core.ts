import { account } from "./account";
import { home } from "./home";
import { worker } from "./worker";

export const core = new sst.aws.React("Core", {
  path: "packages/core",
  link: [home, worker, account],
});

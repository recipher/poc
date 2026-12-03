import { account } from "./account";
import { worker } from "./worker";

export const core = new sst.aws.React("Core", {
  path: "packages/core",
  link: [worker, account],
});

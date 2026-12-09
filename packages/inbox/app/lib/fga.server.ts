import { fgaClient } from "@poc/fga";
import { nextFga } from "@poc/fga/next.server";
import { Resource } from "sst";

/**
 * The Inbox's FGA (ADR 0036), through its `Fga` link: `fga.asker(email)`
 * asks as the request's User. Without the link, on a stage without FGA,
 * every question throws `FgaUnavailable`.
 */
export const fga = nextFga(
  "Fga" in Resource ? fgaClient(Resource.Fga) : undefined,
);

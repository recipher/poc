import { homeEndpoint } from "@poc/tools/react-router.server";

import { entitiesDataContext } from "../data/legal-entities.server";
import { isAdministratorAs } from "../data/legal-entity-access.server";
import type { DraftReview } from "../data/schedules.server";
import { auth } from "./auth.server";
import { fgaContext } from "./fga.server";
import { slug } from "./pages";

/** What `GET /home` answers with: what Home shows an Administrator. */
export interface HomeSummary {
  /** The Drafts awaiting approval. */
  draftSchedules: DraftReview;
}

/**
 * Entities' `GET /home`, for Home's own credential (ADR 0107) and an
 * Administrator, asked live, alone.
 */
export const home = homeEndpoint({
  slug,
  checkHomeCredential: auth.checkHomeCredential,
  permitted: (context) => isAdministratorAs(context.get(fgaContext)),
  read: async ({ context }): Promise<HomeSummary> => ({
    draftSchedules: await context.get(entitiesDataContext).countAllDrafts(),
  }),
});

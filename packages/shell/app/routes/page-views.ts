import { pageViewsAction } from "../lib/page-views.server";
import { shellPublisher } from "../lib/publisher.server";

/**
 * `POST /page-views`: the Shell's browser side's batches of Page views, put
 * on the Bus for Service's Trails (ADR 0037). It always answers 204.
 */
export const action = pageViewsAction({ publisher: shellPublisher });

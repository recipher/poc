import { auth } from "../lib/auth.server";
import { slug } from "../lib/slug";
import { homeEndpoint } from "./endpoint.server";

/** Time's `GET /home`, for Home's credential alone (ADR 0107). */
export const home = homeEndpoint({
  slug,
  checkHomeCredential: auth.checkHomeCredential,
});

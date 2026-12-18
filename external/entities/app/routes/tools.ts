import { tools } from "../tools/endpoints.server";

/**
 * `/tools`: lists the Tools Entities offers the Assistant, to the Shell's
 * server with the credential (ADR 0091). The root's middleware refuses
 * anyone else, a signed-in browser included.
 */
export const loader = tools.list.loader;

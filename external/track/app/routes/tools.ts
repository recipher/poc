import { tools } from "../tools/endpoints.server";

/**
 * `/tools`: lists the Tools Track offers the Assistant and External
 * agents, to the Shell's server or the MCP gateway with the credential
 * (ADRs 0091 and 0101). The root's middleware refuses anyone else, a
 * signed-in browser included.
 */
export const loader = tools.list.loader;

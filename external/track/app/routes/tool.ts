import { tools } from "../tools/endpoints.server";

/**
 * `/tools/<name>`: runs one of Track's Tools as the credential's User
 * (ADR 0091), for the Shell's server or the MCP gateway. The root's
 * middleware refuses anyone else.
 */
export const action = tools.run.action;

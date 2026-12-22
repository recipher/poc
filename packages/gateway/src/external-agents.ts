// The approved External agents (ADR 0102): the one list, which `infra/`
// imports into Auth0 and Settings names Connections from. It depends on
// nothing, as `infra/` imports it.

export interface ExternalAgent {
  /** Names its resources in `infra/`: changing it imports the agent afresh, ending its Connections. */
  id: string;
  /** What Settings calls it. */
  name: string;
  /** The client document it publishes, which Auth0 imports it by. */
  document: string;
  description: string;
}

export const externalAgents: ExternalAgent[] = [
  {
    // Claude Code has a document of its own, and isn't approved.
    id: "Claude",
    name: "Claude",
    document: "https://claude.ai/oauth/mcp-oauth-client-metadata",
    description: "Claude on the web, desktop and mobile",
  },
];

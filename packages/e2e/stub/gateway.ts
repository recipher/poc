// The MCP gateway in the suite: as a stage runs it (`@poc/gateway/stage`),
// from the links `playwright.config.ts` gives it, over HTTP in place of
// Lambda's events.

import { createServer } from "node:http";

import { toNodeHandler } from "@modelcontextprotocol/node";
import { stageGateway } from "@poc/gateway/stage";

import { gatewayPort } from "./config.ts";

createServer(toNodeHandler({ fetch: stageGateway().answer })).listen(
  gatewayPort,
);

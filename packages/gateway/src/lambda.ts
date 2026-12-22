import { functionUrlHandler } from "./function-url.ts";
import { stageGateway } from "./stage.ts";

const { origin, answer } = stageGateway();

/** The gateway on a stage (`infra/gateway.ts`). */
export const handler = functionUrlHandler(origin, answer);

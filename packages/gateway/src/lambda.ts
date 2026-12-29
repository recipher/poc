import { functionUrlHandler } from "./function-url.ts";
import { stageGateway } from "./stage.ts";

const { origin, answer } = stageGateway();

export const handler = functionUrlHandler(origin, answer);

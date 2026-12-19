// `@poc/tools`: what an App offers the Assistant, and the envelope the Shell
// reaches it by. Framework-neutral; the route handlers are in
// `@poc/tools/react-router.server`.

export {
  askedOf,
  credentialHeader,
  fitToLog,
  isToolPath,
  type ListedTool,
  listedTool,
  listSize,
  logToolCall,
  type Refusal,
  resultBytes,
  resultLimitBytes,
  rowCount,
  type ToolAnswer,
  type ToolCall,
  type ToolCallLog,
  type ToolCallLogLevel,
  type ToolError,
  type ToolKind,
  type ToolListing,
  toolPath,
  toolsPath,
} from "./envelope.ts";
export { mayUseTools } from "./gate.ts";
export {
  type AnyTool,
  callTool,
  type Called,
  defineTool,
  invalidInput,
  listTools,
  notFound,
  note,
  recordId,
  refuse,
  type Tool,
  ToolRefusal,
} from "./tool.ts";

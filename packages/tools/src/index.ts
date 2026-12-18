// `@poc/tools`: what an App offers the Assistant, and the envelope the Shell
// reaches it by. Framework-neutral; the route handlers are in
// `@poc/tools/react-router.server`.

export {
  askedOf,
  credentialHeader,
  isToolPath,
  type ListedTool,
  listSize,
  logToolCall,
  type Proposed,
  type Refusal,
  resultBytes,
  resultLimitBytes,
  rowCount,
  type ToolAnswer,
  type ToolCall,
  type ToolCallLog,
  type ToolError,
  type ToolKind,
  type ToolListing,
  type ToolStep,
  toolPath,
  toolsPath,
} from "./envelope.ts";
export { mayUseTools } from "./gate.ts";
export {
  type ActingTool,
  type AnyTool,
  callTool,
  type Called,
  defineTool,
  listTools,
  notFound,
  note,
  type ReadingTool,
  refuse,
  type Tool,
  ToolRefusal,
} from "./tool.ts";

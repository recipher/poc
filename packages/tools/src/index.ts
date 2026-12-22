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
  loggedOutOfDate,
  logToolCall,
  type Proposed,
  type Refusal,
  resultBytes,
  resultLimitBytes,
  rowCount,
  type ToolAnswer,
  type ToolCall,
  type ToolCallLog,
  type ToolCallStep,
  type ToolCallLogLevel,
  type ToolError,
  type ToolKind,
  type ToolListing,
  type ToolStep,
  toolPath,
  toolsPath,
} from "./envelope.ts";
export { mayUseTools } from "./gate.ts";
export { isLinkKey, isShellPath } from "./links.ts";
export {
  type AnyTool,
  callTool,
  DoFailed,
  type Called,
  defineTool,
  invalidInput,
  listTools,
  notFound,
  note,
  pageFields,
  pageNumber,
  recordId,
  searchText,
  outOfDate,
  refuse,
  type Tool,
  ToolRefusal,
} from "./tool.ts";

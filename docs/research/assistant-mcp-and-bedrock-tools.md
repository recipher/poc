# What do MCP and Bedrock's tool use each require and offer?

Research for [#898](https://github.com/recipher/poc/issues/898), under the map [#896](https://github.com/recipher/poc/issues/896). Read on 2026-12-17 from the AWS and Anthropic docs, the MCP specification `2026-07-28`, and the TypeScript SDK's source at `fae78de` (2.6.0). Facts and trade-offs only: the choice is [#900](https://github.com/recipher/poc/issues/900)'s. Nothing here called Bedrock. What I ran myself, or couldn't verify, is marked.

## Short answer

- **They are two separate joins.** Bedrock's tool use is between the Shell and Claude. MCP would be between the Shell and the Apps. On the API we use, Bedrock never talks to our Apps: the Shell runs every call and returns the result. So Claude can't tell whether a tool is behind MCP or plain HTTP, and the choice costs nothing in model quality or tokens.
- **ConverseStream does what v2 needs**: streamed and parallel tool calls, strict schemas, and caching of definitions, for Haiku 5.5 and Sonnet 5.5 from `eu-west-2`. It doesn't offer tool search or MCP.
- **v1 already has thinking on, contrary to its comment.** Both models think by default when the request doesn't say otherwise, and `bedrock-model.ts` doesn't. Sonnet 5.5 can't turn it off completely. Thinking blocks must be passed back in a tool loop.
- **MCP is now stateless**, which suits Lambda: one POST per request, with no session or handshake. Its SDK's handler takes a web `Request` and returns a `Response`, the shape of a React Router or Next.js route.
- **Plain HTTP loses** a standard envelope, discovery, protocol version negotiation and ready-made clients. MCP can be added later as one more route per App if each tool is defined apart from its transport. The larger part of opening to outside clients is OAuth, which neither option gives for free.

## Bedrock

### How a tool call works

The Shell sends tool definitions in `toolConfig`. The reply stops with `tool_use`. The Shell runs the tool and sends the result in a new user message, and the model carries on ([client-side tool use](https://docs.aws.amazon.com/bedrock/latest/userguide/tool-use-client-side.md)). One reply is therefore several model calls, each resending the whole history.

| Need              | On ConverseStream                                                                                                                                                                                             | Source                                                                                                                                                                                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Models and Region | Haiku 5.5 and Sonnet 5.5 both list client-side tool calling, structured outputs, explicit prompt caching and application inference profiles on `bedrock-runtime`, with geo (`eu.`) inference from `eu-west-2` | [Haiku card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-haiku-5-5.html), [Sonnet card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-sonnet-5-5.html)                                                                              |
| Streaming         | A block start carries the tool's name and `toolUseId`. Deltas carry `input` as pieces of a string. `messageStop` carries the stop reason                                                                      | [start](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_ToolUseBlockStart.html), [delta](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_ToolUseBlockDelta.html), [stop](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_MessageStopEvent.html) |
| Parallel calls    | On by default. We choose whether to run them together or in order. Every result goes back in one user message, before any text                                                                                | [parallel tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/parallel-tool-use)                                                                                                                                                                                                        |
| Tool choice       | Haiku: `auto`, `any` or a named tool. **Sonnet: `auto` only**, and forcing a tool is a 400. The card also lists `none`, but Converse has no such field                                                        | Cards above, [ToolChoice](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_ToolChoice.html), [forcing tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools#forcing-tool-use)                                                                             |
| Results           | `json`, `text`, documents and images, with a `status` of `success` or `error`                                                                                                                                 | [ToolResultBlock](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_ToolResultBlock.html), [content](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_ToolResultContentBlock.html)                                                                                     |
| Names             | 1 to 64 characters of `[a-zA-Z0-9_-]`                                                                                                                                                                         | [ToolSpecification](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_ToolSpecification.html)                                                                                                                                                                                             |

- **Off production isn't quite production**: a design tested on Haiku that forces a tool fails on Sonnet.
- **Switching parallel calls off** is `disable_parallel_tool_use` inside Anthropic's `tool_choice`. Converse's [`auto`](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_AutoToolChoice.html) has no such field. Whether it can go through `additionalModelRequestFields` is unverified, so the Shell should cope with several calls, including two proposed actions.
- **There's no documented way on Converse to say "answer now, no more tools"** while keeping the definitions. A cap on tool calls needs one: perhaps `none` through `additionalModelRequestFields`, or an error result telling the model to answer. Both are untested.
- **Stop reasons to handle**: `max_tokens` can cut a call off halfway, and `malformed_tool_use` exists. v1 reads no stop reason, so a reply cut off at 4,096 tokens is saved as `complete`.
- **IAM**: more calls to the same operation need nothing new. Raw InvokeModel streaming is the same IAM action the Shell already has, `bedrock:InvokeModelWithResponseStream` (`infra/assistant.ts`).

### Strict schemas

`strict: true` on a tool guarantees that its name and input match the schema ([structured outputs](https://docs.aws.amazon.com/bedrock/latest/userguide/structured-output.html)). It works on ConverseStream and with cross-Region inference, and our AWS SDK (3.1187.0) has the field. Its limits shape how tools are written:

- Every object must set `additionalProperties: false`. `minimum`, `maximum`, `minLength`, `maxLength` and recursion aren't supported. `date` formats, enums and most `pattern`s are.
- At most 12 optional properties and 16 union-typed ones in a schema, by AWS's page. Anthropic's page says 24 optional and 16 union in total over all strict tools, and at most 20 strict tools in a request ([limits](https://platform.claude.com/docs/en/build-with-claude/structured-outputs#schema-complexity-limits)). Design to the lower figures. Whether AWS's 12 is per tool or per request is unclear.
- **The first use of a new schema can take up to about 90 seconds to compile**, then it's cached for 24 hours per account. Anthropic's page adds that changing the _set_ of tools invalidates that cache. A reply is cut off at 108 s (90% of 120 s), so a User who meets a cold schema may time out.

Strict checks shape, not truth or permission: the App still validates everything.

### Caching and token cost

- **Definitions are cacheable**, in `tools`, `system` and `messages`: at least 512 tokens, up to 4 checkpoints, for 5 minutes or 1 hour, on both models ([prompt caching](https://docs.aws.amazon.com/bedrock/latest/userguide/prompt-caching.html)).
- **The prefix runs tools, then system, then messages**, and changing a tool definition invalidates all of it ([what invalidates the cache](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-use-with-prompt-caching)). v1's checkpoint after the system prompt therefore already covers tools. One on the tools themselves helps only if the system prompt varies between requests.
- **A hit isn't guaranteed.** Entries live on the server that wrote them, so `eu.` routing can write again instead of reading. The lookback covers about 20 content blocks, which a long tool loop can pass.
- **Fixed overhead**: 286 tokens for the tool-use system prompt on either model with `auto` ([pricing](https://platform.claude.com/docs/en/about-claude/pricing#tool-use-pricing)). Definitions, calls and results are then ordinary input and output tokens.

As a scale, suppose 15 tools of about 200 tokens each (my assumption), so 3,286 tokens with the overhead, at the rates in `limits.ts`:

| Per model call | Uncached | Cache write | Cache read    |
| -------------- | -------- | ----------- | ------------- |
| Sonnet 5.5     | $0.0072  | $0.0090     | $0.0004       |
| Haiku 5.5      | $0.0004  | $0.0005     | under $0.0001 |

Definitions are cheap once cached. Results are the open-ended cost, since each is resent on every later call. Measure with real usage: Bedrock's token counting isn't offered for these models on `bedrock-runtime` (cards above).

### Many tools, tool search and MCP

- Anthropic says choosing gets worse past 30 to 50 tools, and suggests tool search from 10 tools or 10,000 tokens of definitions ([tool search](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool)). It also advises fewer, broader tools, with names prefixed by service ([defining tools](https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools)).
- **Tool search exists on Bedrock for both models, but not through Converse**: only InvokeModel and its streaming form, or the `bedrock-mantle` endpoint ([AWS](https://docs.aws.amazon.com/bedrock/latest/userguide/model-parameters-anthropic-claude-messages-tool-use.html#model-parameters-anthropic-claude-tool-search-tool)). Using it means rewriting `bedrock-model.ts` to Anthropic's request format. The `Model` interface would hide that.
- **Bedrock has no MCP support on the API we use.**

| AWS or Anthropic offering                                                                                                                                             | Why it doesn't apply as things stand                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anthropic's [MCP connector](https://platform.claude.com/docs/en/agents-and-tools/mcp-connector)                                                                       | Bedrock isn't on its availability list                                                                                                                                                                      |
| Bedrock's [server-side tools](https://docs.aws.amazon.com/bedrock/latest/userguide/tool-use-server-side.html), which do speak MCP to a Lambda or an AgentCore Gateway | Responses API only, which neither model card supports. It also requires `require_approval: "never"`                                                                                                         |
| [AgentCore Gateway](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/gateway-using.html), a managed MCP front for APIs and Lambdas                       | [In London](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/agentcore-regions.html), and speaks `2026-07-28`, but it's a new AWS resource, and the Shell would still call it as an MCP client |
| [Claude Managed Agents on Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/claude-managed-agents-bedrock.html)                                           | In preview, and runs the whole loop itself in place of our reply route                                                                                                                                      |

### Thinking, which v1 believes is off

`bedrock-model.ts` says "no extended thinking" but sends no `thinking` field. On Claude 5 and later, AWS says, omitting it "doesn't turn thinking off": the model thinks adaptively, bills that as output, and counts it towards `maxTokens` ([adaptive thinking](https://docs.aws.amazon.com/bedrock/latest/userguide/claude-messages-adaptive-thinking.html)). I haven't confirmed it with a live call.

|                           | Haiku 5.5                      | Sonnet 5.5                                                                   |
| ------------------------- | ------------------------------ | ---------------------------------------------------------------------------- |
| Nothing sent (v1 today)   | Thinks, `medium` effort        | Thinks, `high` effort                                                        |
| `thinking: disabled`      | Off, at `high` effort or below | **400 error**                                                                |
| `thinking: between_tools` | 400 error                      | No thinking before responding, but short progress updates between tool calls |

On Converse these go in `additionalModelRequestFields`, with effort under `output_config` (same page). They have to differ per model.

In a tool loop:

- Thinking blocks must be passed back complete and unmodified with the tool result ([thinking with tools](https://docs.aws.amazon.com/bedrock/latest/userguide/claude-messages-extended-thinking.html#claude-messages-extended-thinking-tool-use)). By default their text is empty and only a signature remains, so code that drops empty blocks breaks this.
- Each block is tied to the exact system prompt, tools and earlier messages. If any changed, newer AWS accounts (first used Claude on or after 2026-08-31) get a 400 ([preserved thinking](https://docs.aws.amazon.com/bedrock/latest/userguide/claude-messages-thinking-block-binding.html)). So the system prompt and tools, dates included, must be fixed for the length of a reply.
- v1's `Model` streams only text and usage, and its `Turn` holds only text. Both must grow to carry tool calls, results and opaque thinking blocks.

## MCP

### The current specification

The current version is [`2026-07-28`](https://modelcontextprotocol.io/specification/2026-07-28), a large break from `2025-11-25`. It removed sessions, the `initialize` handshake, the GET stream and resumable streams ([changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog)). Advice written before mid-2026 about sticky sessions no longer applies.

- **Transport**: one endpoint taking POST. Each request is one JSON-RPC message, answered with one JSON object or an event stream scoped to that request. The client must accept both. It must also send `MCP-Protocol-Version`, `Mcp-Method` and, for a tool call, `Mcp-Name` headers matching the body. The server must refuse an invalid `Origin` with a 403 ([Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)).
- **Versions**: every request states its protocol version. A server that doesn't support it answers 400 with the versions it does, and the client retries. Servers must implement `server/discover`; calling it is optional ([versioning](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning)). **This versions the protocol, not our tools**: a renamed tool or a narrower input still needs [ADR 0024](../adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)'s discipline.
- **Listing**: `tools/list` may vary by the caller's authorization, should be in a stable order (for prompt caching), and carries a lifetime and a `public` or `private` cache scope ([tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools), [caching](https://modelcontextprotocol.io/specification/2026-07-28/server/utilities/caching)).
- **Annotations**: `readOnlyHint` (default false), `destructiveHint` (default true), `idempotentHint` (default false) and `openWorldHint` (default true) ([schema](https://github.com/modelcontextprotocol/specification/blob/main/schema/2026-07-28/schema.ts)). They are hints that nothing enforces, to be distrusted unless the server is trusted. Bedrock has no field for them: the Shell would read them, not Claude.
- **Results**: `content` for the model and `structuredContent` for code, checked against an optional `outputSchema`. A failure the model can correct is a result with `isError: true`; a malformed request is a JSON-RPC error. These map directly onto Converse's `json` and `status: "error"`.
- **Names** may hold 128 characters and dots, where Bedrock allows 64 and none. The spec suggests that a client joining several servers prefix names itself.

### Confirming an action

A tool can answer `input_required` with a question for the User. The client asks, then repeats the call with the answer and an opaque `requestState` ([multi round-trip requests](https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr)). That resembles our confirmation step and keeps no state on the server, but it isn't enough alone:

- The App must sign `requestState`, and should tie it to the User, the call and a short expiry. The spec says this doesn't make it single-use: "done only once" needs a record in the App ([#904](https://github.com/recipher/poc/issues/904)).
- The App has only the client's word that a User answered.

### Authorization

Optional, but an HTTP server that has it should follow the spec ([authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)). In full, the App is an OAuth 2.1 resource server. It publishes protected resource metadata, takes a bearer token on every request, accepts only tokens issued for itself, and must not pass a token on. Clients obtain tokens by a browser flow with PKCE and the `resource` parameter.

With the Assistant as the only caller, a private arrangement between Shell and App is possible, at the cost of not conforming. Under the spec, one token for all five Apps wouldn't conform. How the User is proven is [#899](https://github.com/recipher/poc/issues/899)'s.

### On Lambda behind CloudFront

It fits. Nothing is held between requests, and the SDK can answer in plain JSON (`responseMode: 'json'`), so it needs no streaming. Points to watch:

- A `subscriptions/listen` stream would hold a Lambda open until it times out. The SDK's own advice for serverless hosts is to set `listChanged: false` ([scaling](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/serving/sessions-state-scaling.md)).
- SST's sites use CloudFront's `AllViewerExceptHostHeader` policy (`ssr-site.ts`), which forwards every header but `Host` ([policy](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/using-managed-origin-request-policies.html#managed-origin-request-policy-all-viewer-except-host-header)). So `Authorization` and the `Mcp-*` headers should arrive, and a `Host` check in the App needs care. Not tested on a stage.
- These points are the same for plain HTTP: the Shell is outside the VPC and would call the App's public URL, the App's server stops at 30 s, and a paused cluster takes about 15 s to resume (`infra/worker.ts`). That comes out of the reply's 108 s.

### The TypeScript SDK in our Apps

Version 2 splits into `@modelcontextprotocol/server` and `/client`, both 2.6.0, needing Node 20 and Zod `^4.2`, which our Apps' Zod satisfies.

- **Server**: `createMcpHandler(factory)` returns `fetch(request, { authInfo })`, building a new server per request ([serving](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/serving/http.md)). It checks no token, `Host` or `Origin` itself; the package has helpers for each.
- **React Router**: all five Apps in v2 use it (8.5), so this is the case that matters. A [resource route](https://reactrouter.com/how-to/resource-routes)'s `action` gets a `Request` and may return a `Response`, so the handler drops in. It must answer 401, not redirect to sign-in, so it needs different treatment from the root's `auth.middleware`.
- **Next.js**: only Access uses it, and its tools are out of scope. A [route handler](https://nextjs.org/docs/app/getting-started/route-handlers) has the same shape, with `proxy.ts` in place of the middleware.
- The SDK's docs have no recipe for either framework. I haven't mounted it in an App.

I ran the 2.6.0 server and client against each other in a scratch directory, in one process:

- **The client speaks the old protocol by default**: three requests of handshake, then the listing, which it didn't cache. Pinned to `2026-07-28` it made one request (`server/discover`) before the listing, or none when given a saved discovery result, and reused the listing for its stated lifetime.
- **Its schemas aren't ready for Bedrock's strict mode.** `z.object` inputs came out without `additionalProperties: false`, and `.min()` became `minimum` or `minLength`. Something must convert them, whichever transport is chosen.
- Invalid input came back as an `isError` result naming the fields, usable by the model as it is.
- Minified bundles were about 446 KB (server) and 461 KB (client), of which Zod alone is about 66 KB.

The SDK moves quickly: 2.1.0 to 2.6.0 between 23 September and 17 December 2026. External Apps have their own lockfiles, so versions would drift, which the protocol is designed to allow.

## MCP against plain HTTP with a shared schema package

Plain HTTP here means a route such as `POST /assistant/tools/:name` in each App, with Zod schemas and an envelope in a shared `@poc/*` package.

|                         | MCP                                                                                   | Plain HTTP and a shared package                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Claude's view           | The same                                                                              | The same                                                                                                                   |
| Model-facing definition | Standard: name, description, input and output schemas, annotations                    | Ours to define; it can copy MCP's fields                                                                                   |
| Discovery               | `tools/list`, with a cache lifetime. The Shell always sees the App's deployed tools   | Built in: no extra request, but the Shell's copy can differ from a separately deployed App's. Or add our own listing route |
| Types in the Shell      | Schemas arrive at run time, so inputs and results are untyped without the package too | Typed at compile time, as of the version each side vendored                                                                |
| Skew between deploys    | The protocol negotiates its own version. Tool changes are still ours                  | All ours, under ADR 0024                                                                                                   |
| Errors                  | Standard split between correctable and protocol errors                                | Ours to define, with HTTP statuses                                                                                         |
| Confirmation            | `input_required` exists, but signing and once-only are ours                           | A propose route and a confirm route, with the same work                                                                    |
| Who the User is         | An OAuth profile to conform to, or knowingly not                                      | Whatever #899 decides                                                                                                      |
| Dependencies            | The SDK in five Apps and the Shell, three of them vendoring and locking separately    | Zod, already there                                                                                                         |
| Requests                | Listing per App, cached, then one per call                                            | One per call                                                                                                               |
| Testing                 | The SDK's client can drive a handler in process                                       | Call the route with a `Request`, as our route tests do                                                                     |
| Outside clients later   | The protocol is done; OAuth and consent remain                                        | The protocol and OAuth both remain                                                                                         |
| Main risk               | A young protocol that broke compatibility this year, for a single caller we control   | A home-made protocol that slowly grows into MCP                                                                            |

**A middle way** is to define tools in MCP's shape but serve them over plain HTTP.

### What is lost without MCP

Ready-made clients and tools (inspectors, AgentCore Gateway, desktop clients), a tested envelope and error model, protocol negotiation, and a discovery format. Nothing is lost between Claude and the Shell. With one caller, the practical loss now is mostly design work we'd do ourselves.

### What adding MCP later would take

1. One route per App that registers the same tools with `createMcpHandler`. It's small if a tool is a plain object (name, description, Zod input and output, annotations, and a function of a User and an input) that knows nothing of its transport.
2. For outside clients: protected resource metadata, tokens issued for each App, client registration, consent, rate limits and `Origin` checks. This is the bulk, and starting with MCP doesn't avoid it.
3. The Shell may stay on plain HTTP or move over: both routes can serve the same tools.

What keeps it cheap: names of at most 64 characters without dots, prefixed by App; object schemas for input; JSON results with an output schema; correctable errors kept apart from failures; and no state held between calls.

## What this means for other tickets

- **#900**: offering a User only the tools of Apps they may view creates many tool sets. Each has its own prompt cache, and with `strict` its own compilation of up to 90 s. One fixed, ordered list, with the App refusing, avoids both, but shows the model tools it can't use. Any change to the list during a reply also breaks thinking blocks.
- **#906, thinking**: "no extended thinking" isn't true of v1 today and can't be fully true on Sonnet 5.5. Thinking shares the 4,096-token limit, which applies to each model call, not to the reply.
- **#906, counting**: usage arrives once per model call, so cost must be summed. The Conversation cap must not be: `isFull` reads the last reply's input tokens, and a sum over several calls would close a Conversation early. Haiku's price is five times higher for any single call over 100,000 tokens ([pricing](https://platform.claude.com/docs/en/about-claude/pricing#long-context-pricing)), which the price table doesn't model.
- **#906, the most tool calls**: Converse has no setting for it. The Shell's loop has to count, and then get a final answer out of the model (see above).
- **#906, choice of model**: Haiku and Sonnet differ in tool choice, thinking settings and default effort, so a pass on Haiku isn't proof for Sonnet.
- **#904 and the hostile text question**: Anthropic's advice is to keep record text inside tool results, never in the system prompt ([handling tool calls](https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls)).
- **#905**: if a later reply's history drops earlier tool calls, the model sees only the text that was saved. If it keeps them, they count towards the cap on every call.

An update to [the provider research](https://github.com/recipher/poc/blob/research/claude-eu-provider/docs/research/claude-eu-provider.md): the model cards now list Haiku 5.5 and Sonnet 5.5 as callable in London alone, by bare model ID, as well as through `eu.`.

## Not verified

- Anything needing a live call: thinking on in v1, strict compile times, cache hit rates through `eu.`, and real token counts of definitions.
- `disable_parallel_tool_use`, or a `none` tool choice, through Converse's `additionalModelRequestFields`.
- `status` on tool results for the 5.5 models: the API reference names only "Claude 3 and 4", probably an old note.
- Whether AWS's limit of 12 optional properties is per tool or per request.
- The SDK inside a React Router or Next.js App, and MCP's headers through our CloudFront on a stage.
- How well Haiku 5.5 chooses tools compared with Sonnet 5.5: I found no primary source for our kind of question.

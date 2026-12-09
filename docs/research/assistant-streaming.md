# How should the Assistant's replies stream from AWS to the Shell?

Research for [#395](https://github.com/recipher/poc/issues/395), under the map [#393](https://github.com/recipher/poc/issues/393). Read 2026-12-09 against SST 4.17.2 (the version pinned in `package.json`) and the AWS docs linked below. AWS prices quoted are the US East examples on AWS's pricing pages, which don't list London (`eu-west-2`); London is usually a little higher.

## Recommendation

**Stream each reply as server-sent events from a resource route on the Shell's own server**, e.g. `POST /assistant/replies` beside `page-views`. The Shell's server is already a response-streaming Lambda function URL behind CloudFront, so this adds no AWS resource or IAM principal. The panel is drawn by the Shell on the Shell's origin, so the request carries the Shell's Session cookie and goes through the Shell's existing `@poc/auth` middleware like any loader or action. Under `sst dev` it's plain Node streaming from `react-router dev` on the laptop, and in e2e it needs no stub beyond a fake model.

One change goes with it: **raise the Shell's `server.timeout`** in `infra/shell.ts` from SST's default of 20 seconds, which would cut off a long reply. Something like 120 seconds fits CloudFront's default response-timeout quota (1 to 120 seconds) without a quota request. It raises the Lambda timeout for every Shell request, not only the Assistant's.

Neither WebSocket option fits a one-request, one-reply stream. Both still need a Lambda held open for the whole Claude call, so they don't save the duration cost. On top of that, API Gateway WebSockets add a new API, a connections table and a hand-off Lambda, because a route's integration times out at 29 seconds. Realtime (IoT Core) doesn't guarantee message order, and it would mean per-User topics and private text crossing a channel that ADR 0016 keeps free of data.

## What the Shell runs on today

- `infra/shell.ts` deploys the Shell as `sst.aws.React("Shell", …)`, outside the VPC, with no `server` options, so it takes SST's defaults.
- **The server already streams.** SST's React component builds the server with `streaming: true` (`.sst/platform/src/components/aws/react.ts:474`). Its handler (`.sst/platform/functions/react-server/server.mjs`) wraps React Router's request handler in `awslambda.streamifyResponse` and writes each chunk of the `Response` body to the stream as it's read. A resource route that returns a `Response` whose body is a `ReadableStream` therefore streams to the browser.
- `streaming: true` sets the function URL's `invokeMode` to `RESPONSE_STREAM` (`function.ts:2744`).
- **Timeouts.** `server.timeout` defaults to `"20 seconds"` (`ssr-site.ts:849`), and SST uses that same value as the CloudFront origin's `readTimeout` (`ssr-site.ts:1856`). SST's doc comment says CloudFront limits this to 60 seconds by default (`ssr-site.ts:342`). AWS's current quota page says 1 to 120 seconds, so SST's comment is out of date.
- **Protection** defaults to `"none"` (`ssr-site.ts:147`): the function URL is public (auth type `NONE`) and CloudFront signs nothing. That matters because OAC on a Lambda origin would make POST bodies carry a payload hash.
- The other Apps set `server: { timeout: "30 seconds" }` (e.g. `infra/worker.ts:88`). The Shell has no such override.

## Option 1: Lambda response streaming (function URL behind CloudFront)

Two ways to do it: (a) a route on the Shell's existing server, which is the recommendation, or (b) a separate `sst.aws.Function` with `url: true, streaming: true` routed under the Shell's domain.

**Timeouts and duration**

- The Lambda timeout caps the whole stream. It's up to 900 seconds. "Streamed responses are not interrupted or stopped when the invoking client connection is broken. Customers are billed for the full function duration." ([Lambda response streaming](https://docs.aws.amazon.com/lambda/latest/dg/configuration-response-streaming.html))
- CloudFront's **response timeout** applies "after forwarding a request to the origin" and "after receiving a packet of a response from the origin and before receiving the next packet" ([Origin settings](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/DownloadDistValuesOrigin.html#DownloadDistValuesOriginResponseTimeout)). It limits the gap between packets, not the whole reply. The quota is 1 to 120 seconds, and more can be requested ([CloudFront quotas](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html#limits-web-distributions)). The risky gap is the wait before the first token, during the model's thinking, so send an SSE comment (`: ping`) every few seconds.
- CloudFront's **response completion timeout** sets a maximum for the whole response. "If you don't set a value … CloudFront doesn't enforce a maximum value" (same page), and SST doesn't set one.
- For a POST, if the origin stops responding past the read timeout, CloudFront "drops the connection and doesn't try again" (same page). That's the right behaviour for a reply.
- In practice the Shell's `server.timeout` is the binding limit. Because SST uses one value for both the Lambda timeout and CloudFront's `readTimeout`, it can't go above 120 without a CloudFront quota increase, unless the CDN is transformed separately.

**Payload**

- Streamed responses can be up to 200 MB, against 6 MB buffered. The first 6 MB has uncapped bandwidth, and after that it's capped at 2 MBps (same Lambda page). A chat reply is a few KB, so neither limit matters.
- The note that "Lambda function URLs do not support response streaming within a VPC environment" (same page) is about a client inside a VPC calling a function URL. The Shell is outside the VPC. The VPC-attached Apps (e.g. Worker, `vpc: network`) already stream SSR through their function URLs.

**Session check**

- This is a same-origin `fetch` from the Shell's own page, so the Shell's `SameSite=Lax` Session cookie goes with it. The request then passes through the Shell's `@poc/auth` middleware as every Shell request does: Session cookie, then the sign-out record by `sid` ([ADR 0005](../adr/0005-sign-out-is-recorded-server-side-by-sid.md)), and Impersonation if on. The route gets the User and `getSid(context)` like `page-views` does.
- No token minting, CORS or second authoriser is needed.
- Caveat: the Session is checked when the request starts. A sign-out mid-reply doesn't cut the stream, but the Lambda timeout bounds how long it can run.
- With option (b), a separate function, the Session check would have to be rebuilt there: it would need the Shell's cookie secret and the sign-out record grant. That's a new IAM principal, and the reason to prefer (a).

**Cost**

- Lambda duration: $0.0000166667 per GB-second (x86), plus $0.20 per million requests. Streaming is free for the first 6 MB per request, then $0.008 per GB ([Lambda pricing](https://aws.amazon.com/lambda/pricing/)). Function URLs have no separate charge on that page.
- The Lambda is billed for the whole reply while it mostly waits on Claude. At the Shell's 1024 MB default (`ssr-site.ts:1478`), a 30-second reply costs about 30 GB-s, roughly $0.0005. 1,000 replies a day comes to about $15 a month, before the model's own cost.
- A smaller dedicated function would cost less per second (option b), but it isn't worth the extra principal yet.
- CloudFront data transfer is negligible at these sizes.

**Locally under `sst dev`**

- The Shell runs as `react-router dev` on the laptop (`dev: { url: devUrl("shell") }`), so the route streams as ordinary Node `Response` streaming. Nothing in AWS is involved.
- For option (b), SST 4.17.2's Live bridge forwards a streaming function's response in streaming mode (`.sst/platform/functions/bridge/bridge.go:150`, `nodejs-runtime/index.ts:164`). I read the code but didn't run it.
- `npm test` and `npm run e2e` need only a fake model client behind the route.

## Option 2: API Gateway WebSocket API

**Timeouts and duration**

- Integration timeout: "50 milliseconds - 29 seconds for all integration types", not increasable.
- Connection duration: 2 hours. Idle timeout: 10 minutes.

  ([WebSocket quotas](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-execution-service-websocket-limits-table.html))

- So the route Lambda can't hold a long Claude call. It has to hand the prompt to a second, asynchronously invoked Lambda, which streams from Claude and posts each chunk back through the `@connections` management API. That Lambda is billed for the whole reply, as in option 1.

**Payload**

- Message payload: 128 KB. Frame size: 32 KB (bigger messages are split into frames, and an oversize frame closes the connection with 1009). New connections: 500 per second per account and Region (same page).

**Session check**

- At `$connect`, through a Lambda authoriser (result up to 8 KB).
- The browser's WebSocket handshake sends cookies only if the API's custom domain is same-site with the Shell. Even then the authoriser would need the Shell's cookie secret and the sign-out record to repeat `@poc/auth`'s check.
- The simpler route is a short-lived token the Shell's server mints for a live Session, as Nudges do (ADR 0016).
- Either way it's a new principal, and a token for every connection.

**Cost**

- $1.00 per million messages, metered in 32 KB increments, plus $0.25 per million connection-minutes ([API Gateway pricing](https://aws.amazon.com/api-gateway/pricing/)). This comes on top of the same Lambda duration as option 1, plus the `@connections` calls and a connections table.

**Infra and locally**

- New `sst.aws.ApiGatewayWebSocket`, Lambdas, a table and grants: AWS resources and IAM principals that need the user's go-ahead.
- Under `sst dev` the API itself is real AWS. Its route Lambdas run locally through Live.
- e2e would need a WebSocket stub. Isolation doesn't matter, since the Assistant is inert there.

ADR 0016 already rejected this API for Nudges: "we would keep a table of connections and write the fan-out ourselves".

## Option 3: The Realtime channel (AWS IoT Core, ADR 0016)

**Timeouts and duration**

- WebSocket connection lifetime: 24 hours. Keep-alive: up to 1200 seconds ([IoT Core quotas](https://docs.aws.amazon.com/general/latest/gr/iot-core.html)).
- Our authoriser drops each connection after an hour (`disconnectAfterInSeconds: 3600` in `packages/nudge/src/server/authorizer.ts`).
- The publisher still needs a Lambda that holds the Claude call open for the whole reply. The Shell's request can't do it: once it returns, nothing streams.

**Payload and ordering**

- 128 KB per publish. 100 publishes per second per connection, and the excess is discarded. 512 KB/s throughput per connection (same page).
- **"The message broker doesn't guarantee the order in which messages and ACK are received"**, and QoS 0 means "delivered zero or more times" ([MQTT in AWS IoT](https://docs.aws.amazon.com/iot/latest/developerguide/mqtt.html#mqtt-differences)). Token chunks would need sequence numbers, reordering, de-duplication and gap recovery in the panel.

**Session check**

- The Shell would mint a token, as each App does for Nudges.
- Today's authoriser grants subscribe on one App-wide topic, `poc/<stage>/<app>`, shared by every User. Replies would need a per-User or per-Conversation topic and a new grant shape, or every User on the Shell's topic would hear every reply.
- It also contradicts ADR 0016's premise that "a Nudge carries no data … the socket carries nothing private". Replies are private text.

**Cost**

- $0.08 per million connection-minutes and $1 per million messages, metered in 5 KB increments ([IoT Core pricing](https://aws.amazon.com/iot-core/pricing/)). Both publish and delivery count, plus the publisher Lambda's duration.
- Cheap per message, but a message per token adds up, so it would need batching.

**Locally**

- Under `npm run dev`, pages connect to the personal stage's real `Realtime`. The authoriser is `dev: false`, so a change to it means restarting `sst dev` to redeploy (`docs/development.md`).
- e2e uses the stub's local MQTT broker.

## Comparison

|                             | Shell route, SSE (recommended)                                               | API Gateway WebSocket                                                      | Realtime (IoT Core)                                              |
| --------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Longest reply               | Shell `server.timeout` (≤ 120 s at default CloudFront quota; Lambda ≤ 900 s) | Unlimited per connection (2 h), but a hand-off Lambda (≤ 900 s) streams it | Same hand-off Lambda (≤ 900 s); connection 1 h by our authoriser |
| Gap between chunks          | CloudFront response timeout (= `server.timeout`); ping to keep alive         | 10 min idle                                                                | 1200 s keep-alive                                                |
| Per-message limit           | None that matters (200 MB response)                                          | 128 KB message / 32 KB frame                                               | 128 KB; 100 publishes/s per connection                           |
| Order                       | In order (one HTTP stream)                                                   | In order per connection                                                    | Not guaranteed                                                   |
| Session check               | Existing `@poc/auth` middleware, as-is                                       | New `$connect` authoriser and token                                        | New token grants per User or Conversation                        |
| New AWS resources           | None (config change only)                                                    | API, Lambdas, table, grants                                                | Authoriser change, publisher Lambda                              |
| Cost beyond Lambda duration | ~None                                                                        | $1/M messages + $0.25/M conn-min                                           | $1/M messages (5 KB) + $0.08/M conn-min                          |
| `sst dev`                   | Local Node, no AWS                                                           | Real API, Live Lambdas                                                     | Real IoT, `dev: false` authoriser                                |

## Follow-ups for the spec

- **Choose the Shell's `server.timeout`.** 120 seconds is the most the default CloudFront quota allows. Decide whether a reply that hits it shows as cut off or as an error.
- **Keep-alive pings**, and the `Content-Type: text/event-stream` and `Cache-Control: no-store` headers.
- **Read the stream with `fetch` and a body reader, not `EventSource`.** `EventSource` can only send a GET with no body.
- **Abort on close.** When the panel closes, abort the `fetch`. The Lambda keeps running and billing until Claude finishes, so the route should also stop the model call when `request.signal` aborts, where the runtime passes that through. I haven't verified that it does: SST's handler builds the `Request` without a signal.
- **Saving the Conversation.** Write the finished reply once the stream ends, in the same request. The Shell is outside the VPC (`infra/shell.ts`), so wherever Conversations live must be reachable from there, which ties into ADR 0010 and the map's storage question.

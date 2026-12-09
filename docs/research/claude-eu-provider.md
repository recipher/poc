# Which provider serves Claude in the EU: Amazon Bedrock or the Anthropic API?

Research for [#394](https://github.com/recipher/poc/issues/394), under the map [#393 the Assistant](https://github.com/recipher/poc/issues/393). Read in December 2026 from AWS's Bedrock user guide, General Reference and pricing data, and from Anthropic's platform docs. This is input to the provider decision, not the decision.

The requirement: prompts and **Conversations** stay in the EU, as for Novu ([ADR 0020](../adr/0020-notifications-go-through-novu-cloud-in-the-eu.md)), for an SST v4 app in `eu-west-2` (London). Replies must stream.

## Summary

|                             | Amazon Bedrock (EU geo profile, called from `eu-west-2`)                                     | Anthropic API (first party)                      | Claude Platform on AWS (Anthropic-operated) |
| --------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------- |
| Keeps inference in the EU   | **Yes.** `eu.` profiles route only to EU Regions plus London                                 | **No.** `inference_geo` is `global` or `us` only | **No.** Same `global`/`us` geos             |
| Keeps stored data in the EU | Nothing stored for Claude Opus/Sonnet/Haiku 5.5 by default; we store Conversations ourselves | Workspace geo is `us` only                       | Workspace geo not configurable (`us`)       |
| Current models in the EU    | Opus 5.5, Sonnet 5.5, Haiku 5.5 (and Opus 5, Sonnet 5, 4.x)                                  | n/a (not in the EU)                              | n/a                                         |
| Streams                     | Yes (`InvokeModelWithResponseStream`, `ConverseStream`, Messages API)                        | Yes (SSE)                                        | Yes (SSE)                                   |
| Auth                        | IAM (SigV4) from the server's role; Bedrock API keys optional                                | API key                                          | IAM (SigV4) or API key                      |
| Price                       | Standard Anthropic list price **+10%** for geo/in-region                                     | List price; `us` costs 1.1x                      | List price; `us` costs 1.1x                 |

**Recommendation: Amazon Bedrock, using the `eu.` geographic cross-Region inference profile from `eu-west-2`, authenticated by the server's IAM role.** It is the only option of the three that keeps inference in Europe. Details below.

## Anthropic API (first party)

- **Data residency**: two independent settings. _Inference geo_ (`inference_geo` per request, or a workspace default) controls where inference runs; _workspace geo_ controls where data is stored at rest. The only inference geos are `"global"` (default) and `"us"`, and the only workspace geo is `"us"`: "**Inference geo:** Only `"us"` and `"global"` are available. **Workspace geo:** Only `"us"` is currently available." ([data residency](https://platform.claude.com/docs/en/manage-claude/data-residency)). **There is no EU option**, so the Anthropic API fails the must-have.
- **Models**: `inference_geo` is supported on Claude 4.6 and later, including Opus 5.5, Sonnet 5.5 and Haiku 5.5 (same page). Irrelevant here, as neither geo is the EU.
- **Streaming**: yes, SSE on the Messages API.
- **Quotas**: per organisation, by usage tier, in RPM, input tokens per minute (ITPM) and output tokens per minute (OTPM) per model. Start tier: Sonnet 5.5 and Haiku 5.5 at 4,000 RPM, 2,000,000 ITPM, 400,000 OTPM; cache reads don't count toward ITPM. Each tier has a monthly spend cap (Start $500, Build $1,000, Scale $200,000). Raise them with **Request tier increase** in the Console ([rate limits](https://platform.claude.com/docs/en/api/rate-limits)).
- **Pricing** (per million tokens, standard/global; `us` adds 1.1x): Opus 5.5 $4 in / $20 out; Sonnet 5.5 $2 / $10; Haiku 5.5 $0.10 / $0.50 for prompts up to 100,000 tokens ($0.50 / $2.50 above) ([pricing](https://platform.claude.com/docs/en/about-claude/pricing)).
- **Auth**: an API key (`x-api-key`), a long-lived secret we would hold in SST and rotate ourselves.

### Claude Platform on AWS

A newer Anthropic-operated option billed through AWS Marketplace, with SigV4 or API-key auth and workspaces bound to an AWS Region. The Region only picks the gateway: "It does not pin where model inference runs." Its geos are the same `us` and `global`, and its workspace geo isn't configurable ([Claude Platform on AWS](https://platform.claude.com/docs/en/build-with-claude/claude-platform-on-aws#data-residency), [data residency](https://platform.claude.com/docs/en/manage-claude/data-residency)). It fails the must-have too, despite running in our AWS account's billing.

## Amazon Bedrock

### Data residency

- **Geographic cross-Region inference** (the `eu.` prefix) "keeps data processing within specified geographic boundaries (such as US, EU, and APAC)". Requests "stay within that geography"; data travels "encrypted across Amazon's secure network". Where data is kept for abuse detection, it is "stored in the destination region" ([geographic CRIS](https://docs.aws.amazon.com/bedrock/latest/userguide/geographic-cross-region-inference.html)). Data "remains on the AWS network and does not traverse the public internet", and CloudTrail logs every request in the source Region, with `additionalEventData.inferenceRegion` naming where it ran ([cross-Region inference](https://docs.aws.amazon.com/bedrock/latest/userguide/cross-region-inference.html)).
- **From `eu-west-2`, the `eu.` profiles for Opus 5.5, Sonnet 5.5 and Haiku 5.5 route to** Frankfurt, Stockholm, Milan, Spain, Ireland, **London** and Paris. London appears as a destination only when it is the source ([Sonnet 5.5 card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-sonnet-5-5.html), [Haiku 5.5 card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-haiku-5-5.html), [Opus 5.5 card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-opus-5-5.html)). AWS warns not to trust the prefix alone: "call GetInferenceProfile from every source Region that you plan to use and verify all destination Regions" ([supported profiles](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-profiles-support.html)). A geography's destination list "will never change" (same page).
- **Note**: London is UK, not EU. A request from `eu-west-2` may run in London or in an EU Region. That matches where the rest of the stack already runs, but it is worth saying out loud if "EU" is a legal term in our requirement.
- **In-Region (London only)**: Opus 5.5 is the one current model callable with the bare model ID in `eu-west-2` itself: "In-Region inference with the bare model ID is available in `eu-west-2` (London) only" ([Opus 5.5 card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-opus-5-5.html)). Sonnet 5.5 and Haiku 5.5 have no in-Region option anywhere; they need a profile.
- **Avoid `global.`**: global profiles route to "any supported AWS commercial Region worldwide" ([cross-Region inference](https://docs.aws.amazon.com/bedrock/latest/userguide/cross-region-inference.html)).
- **Retention**: Bedrock's model providers "don't have access to Amazon Bedrock logs or to customer prompts and completions" ([data protection](https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html)). Only Claude Fable 5.x requires Bedrock to retain all traffic (30 days); Opus, Sonnet and Haiku don't ([abuse detection](https://docs.aws.amazon.com/bedrock/latest/userguide/abuse-detection.html)). We can set the account's retention mode in `eu-west-2` to `none` to make zero retention explicit ([data retention](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html)). Bedrock keeps no Conversation history: we store Conversations in our own database in `eu-west-2`.

### Models in the EU

Current Claude models with an `eu.` profile, per Anthropic's Bedrock table ([Claude on Bedrock](https://platform.claude.com/docs/en/build-with-claude/claude-on-amazon-bedrock-legacy#api-model-ids)):

| Model                                      | Bedrock model ID                                       | `eu.`                        | Notes                                   |
| ------------------------------------------ | ------------------------------------------------------ | ---------------------------- | --------------------------------------- |
| Claude Opus 5.5                            | `anthropic.claude-opus-5-5`                            | Yes                          | Also in-Region in `eu-west-2`           |
| Claude Sonnet 5.5                          | `anthropic.claude-sonnet-5-5`                          | Yes                          |                                         |
| Claude Haiku 5.5                           | `anthropic.claude-haiku-5-5`                           | Yes                          |                                         |
| Claude Opus 5, Sonnet 5                    | `anthropic.claude-opus-5`, `anthropic.claude-sonnet-5` | Yes                          |                                         |
| Claude Opus 4.6–4.8, Sonnet 4.6, Haiku 4.5 |                                                        | Yes                          |                                         |
| Claude Fable 5.x, Mythos 5.x               |                                                        | **No** (`global`, `us` only) | Fable also needs `aws_review` retention |

All three 5.5 models have a 1M-token context window, 128K max output, and were launched September–October 2026 with end-of-life no sooner than a year after (model cards above). The 5.5 cards carry a warning that they are "offered through one or more inference profiles designated as inference profiles with limited model selection", where "new models or model versions might not be released" ([limited model selection](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-profiles-limited-model-selection.html)). Fable already shows the pattern: no `eu.` profile. Newer models may reach the EU later than the US, or not at all.

### Streaming

Yes. All three 5.5 cards list "Response streaming" on `bedrock-runtime`, with the Messages, Converse and Invoke APIs. Geographic profiles work with `InvokeModelWithResponseStream` and `ConverseStream` ([geographic CRIS](https://docs.aws.amazon.com/bedrock/latest/userguide/geographic-cross-region-inference.html)). `bedrock-runtime` streams as AWS EventStream; the `bedrock-mantle` endpoint uses SSE, but it isn't offered for these models in the EU ([Claude Platform on AWS migration table](https://platform.claude.com/docs/en/build-with-claude/claude-platform-on-aws), model cards). In TypeScript, `@anthropic-ai/bedrock-sdk` gives the Anthropic SDK's Messages interface (including `stream`) over `bedrock-runtime` ([Claude on Bedrock](https://platform.claude.com/docs/en/build-with-claude/claude-on-amazon-bedrock-legacy)).

### Quotas

- Per model, per Region, per account, on `bedrock-runtime`: **cross-Region tokens per minute** (input + output combined), **on-demand (in-Region) tokens per minute**, a **cross-model tokens per day**, and requests per minute for some models ([runtime quotas](https://docs.aws.amazon.com/bedrock/latest/userguide/quotas-runtime.html)).
- Defaults from the [General Reference](https://docs.aws.amazon.com/general/latest/gr/bedrock.html#limits_bedrock), "Each supported Region":

  | Quota                                                                           | Default     | Adjustable |
  | ------------------------------------------------------------------------------- | ----------- | ---------- |
  | Cross-region model inference tokens per minute, Claude Sonnet 5.5               | 6,000,000   | Yes        |
  | Cross-region model inference tokens per minute, Claude Haiku 5.5                | 10,000,000  | Yes        |
  | Cross-region model inference tokens per minute, Claude Opus 5.5                 | 30,000,000  | Yes        |
  | On-demand model inference tokens per minute, Claude Opus 5.5 (London in-Region) | 15,000,000  | No         |
  | Cross-Model Max Tokens Per Day                                                  | 700,000,000 | No         |

  New accounts may get less: defaults "might be updated depending on regional factors, account age, usage history, payment history" so "the quotas that apply to your account might be lower"; check Service Quotas for the real values ([quotas](https://docs.aws.amazon.com/bedrock/latest/userguide/quotas.html)).

- **How tokens count**: each request first reserves input tokens + `max_tokens`, then settles at input + cache writes + output × a burndown rate. Cache reads don't count. The output burndown is **10x for Opus 5.5** (and Opus 5, Sonnet 5), 15x for 4.8, and 5x for 4.7 and below ([token burndown](https://docs.aws.amazon.com/bedrock/latest/userguide/quotas-token-burndown.html)). The page doesn't name Sonnet 5.5 or Haiku 5.5; its fallback is "1:1" unless the model card says otherwise, and their cards don't. Treat their rate as unknown, between 1x and 10x, and measure it with CloudWatch's token metrics. At 10x, a 6M TPM Sonnet 5.5 quota is roughly 600K output tokens per minute. A generous `max_tokens` lowers concurrency either way.
- **Raising them**: in Service Quotas, request an increase on "Cross-Region InvokeModel tokens per minute for {model}"; support then offers to raise the in-Region and daily quotas too. "Priority will be given to customers who generate traffic that consumes their existing quota allocation" ([runtime quotas](https://docs.aws.amazon.com/bedrock/latest/userguide/quotas-runtime.html)). No increases for Legacy or Deprecated models.

### Pricing

Bedrock charges Anthropic's list price for `global.` and **10% more for geographic and in-Region** ("Regional endpoints ... carry a 10 percent pricing premium over global endpoints on Claude 4.5 and later models", [Claude on Bedrock](https://platform.claude.com/docs/en/build-with-claude/claude-on-amazon-bedrock-legacy#global-vs-regional-endpoints)). The price follows the Region we call from ([cross-Region inference](https://docs.aws.amazon.com/bedrock/latest/userguide/cross-region-inference.html)). Per million tokens, Geo and in-Region, **EU (London)**, from AWS's [pricing data](https://aws.amazon.com/bedrock/pricing/):

| Model                            | Input | Output | 5m cache write | 1h cache write | Cache read |
| -------------------------------- | ----- | ------ | -------------- | -------------- | ---------- |
| Claude Opus 5.5                  | $4.40 | $22.00 | $5.50          | $8.80          | $0.22      |
| Claude Sonnet 5.5                | $2.20 | $11.00 | $2.75          | $4.40          | $0.11      |
| Claude Haiku 5.5 (prompts ≤100K) | $0.11 | $0.55  | $0.1375        | $0.22          | $0.011     |

These are exactly 1.1x the global prices ($4/$20, $2/$10, $0.10/$0.50), which match Anthropic's own list ([pricing](https://platform.claude.com/docs/en/about-claude/pricing)). Ireland and N. Virginia are the same. Billing is through AWS Marketplace on our AWS bill. Batch isn't offered for the 5.5 models on Bedrock (N/A in the table), which doesn't matter for chat.

### Auth

- **IAM**: SigV4 with the caller's AWS credentials. Invoking an `eu.` profile needs `bedrock:InvokeModel` (and `bedrock:InvokeModelWithResponseStream` for streaming) on three resources: the inference profile ARN in the source Region, and the foundation model in the source Region and in every destination Region, conditioned on `bedrock:InferenceProfileArn`. Any SCP that blocks Regions must allow the destination Regions or add an inference-profile exception ([geographic CRIS](https://docs.aws.amazon.com/bedrock/latest/userguide/geographic-cross-region-inference.html)). In SST that is a `permissions` entry on the server that calls Claude, with no secret to hold or rotate, the way `infra/subscriber.ts` already grants permissions.
- **Bedrock API keys**: also supported, long-term from the console or short-lived from a token generator, passed as `AWS_BEARER_TOKEN_BEDROCK` ([model cards](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-sonnet-5-5.html), [Claude on Bedrock](https://platform.claude.com/docs/en/build-with-claude/claude-on-amazon-bedrock-legacy#bearer-token-authentication)). Handy for local dev; not needed in deployed stages.
- **Model access**: the account must be subscribed to the Anthropic models in Bedrock first ([Claude on Bedrock](https://platform.claude.com/docs/en/build-with-claude/claude-on-amazon-bedrock-legacy#subscribe-to-anthropic-models)).

### Gaps against the first-party API

Bedrock's `bedrock-runtime` doesn't support the Files API, server-side tools (web search, code execution), the MCP connector, Agent Skills, automatic prompt caching (explicit breakpoints only), or server-side fallback ([Claude on Bedrock](https://platform.claude.com/docs/en/build-with-claude/claude-on-amazon-bedrock-legacy#features-not-supported)). Tools are out of scope for v1 of the Assistant, so none of these matter yet. Explicit prompt caching, a 5-minute or 1-hour TTL, is supported for the system prompt and history (model cards).

## Recommendation

**Use Amazon Bedrock with the `eu.` geographic profile from `eu-west-2`.**

1. **It is the only option that meets the must-have.** The Anthropic API and Claude Platform on AWS offer `global` or `us` inference and US-only storage: no EU.
2. **Model: `eu.anthropic.claude-sonnet-5-5`** as the likely default ($2.20 / $11 per million tokens, 6M TPM default), or `eu.anthropic.claude-haiku-5-5` for a cheaper and faster Assistant. The model choice belongs to the map's "System prompt and model choice" item; both are available in the EU.
3. **Auth by IAM**: give the one server that calls Claude a `permissions` entry for the profile and the destination-Region models. No secret to store. This adds an IAM grant in `infra/`, which needs the user's go-ahead.
4. **Stream** with `@anthropic-ai/bedrock-sdk`'s `messages.stream` (or `ConverseStream`) over `bedrock-runtime`.
5. **Accept** the 10% residency premium, London-or-EU (not strictly EU) routing, and the risk that new models reach the `eu.` profile late or not at all (as with Fable).
6. **Before building**: call `GetInferenceProfile` from `eu-west-2` to confirm the destination list, check the account's real quotas in Service Quotas (a new account may sit below the defaults), and set the Region's retention mode to `none`.

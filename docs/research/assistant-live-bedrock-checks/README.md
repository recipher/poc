# Live checks of Bedrock for Assistant v2

For [What do live calls to Bedrock show about thinking, the cap on tool calls and what a reply costs?](https://github.com/recipher/poc/issues/914). Throwaway: this branch is never merged.

Run on 2026-12-18 against `poc-assistant-haiku` and `poc-assistant-sonnet` in one account, through ConverseStream in `eu-west-2`: 218 model calls, $0.82 at `limits.ts`'s rates ($0.73 of it Sonnet).

- `tools.mjs`: 16 stand-in tool definitions, shaped as the map decided them, and canned results.
- `checks.mjs`: the checks, with a stand-in v2 system prompt and the reply loop the limits ticket describes. `. ./env.sh && node checks.mjs <check> [haiku|sonnet]`.
- `results/*.jsonl`: every model call, with its usage, stop reason and blocks. The `-first-attempt` files are runs whose scenario was flawed (see below).

## What was found

### Thinking by default

Yes, on both models, and it's billed as output.

- A puzzle with a one-number answer, no `thinking` field: Haiku used 868 output tokens for a 3-character answer, Sonnet 590. With thinking `disabled`, Haiku used 142 for the same question, working shown.
- The thinking block's text is always empty: only a signature comes back.
- Thinking is adaptive, so easy turns have none. The Brightside and Colombia questions had no thinking block on either model, with or without the field.
- Sonnet refuses `disabled` with a 400 that names `between_tools`, which it accepts.

### `low` effort

`{ thinking: { type: "adaptive" }, output_config: { effort: "low" } }` in `additionalModelRequestFields` is accepted by both models.

- **Sonnet** thinks less at `low`: none on the puzzle (it worked in its text instead), and one short block in the Leave reply, before `request_leave`. That is about 40 to 90 output tokens a reply, a tenth of a cent.
- **Haiku** doesn't think noticeably less at `low` than with no field: 869 against 868 output tokens on the puzzle, 145 against 187 on the first call of the Leave question. It thinks on most turns that call a tool. At Haiku's rates it's a few hundredths of a cent.
- No field, `low`, `medium` and `high` share one prompt cache. `disabled` and `between_tools` use another, one token different.

### Past the cap

A refusal gets a final answer in text. Of 15 replies that passed the cap (11 on Haiku, 4 on Sonnet, at caps of 10 and 3), none asked for a tool again.

- Both models ask for all 14 lookups in one turn. With a cap of 10 the Shell answers some and refuses the rest in the same turn, and both models then say which Accounts they couldn't check, and guess nothing.
- Sonnet words it as "the Worker App refused the other 12 searches with 'No more lookups in this reply'": it takes the refusal for the App's. The refusal's wording, or the system prompt, should say it's a limit on the reply.
- The first attempt's question ("Who is the Registered manager at each Account?") didn't push Sonnet past the cap: it looked at one Account, saw no such field and stopped. `cap2` names the lookup.

### Dropping thinking from the replay

Accepted, in every form tried, on both models:

- an earlier reply's tool calls and results without its thinking blocks, with the same tools and with a changed tool list;
- the thinking blocks kept, with the tool list changed and with the system prompt changed;
- the thinking block dropped inside a reply, before the tool result goes back.

So this account doesn't enforce the binding AWS documents for accounts that first used Claude on or after 2026-08-31. An account that does may refuse the last three, so thinking blocks should still go back complete within a reply. Changing the tool list empties the whole cache, system prompt included.

### Cost

Thinking at `low`. Dollars at `limits.ts`'s rates.

| Question | Model calls | Sonnet, cold | Sonnet, tools and prompt cached | Haiku, cold | Haiku, tools and prompt cached | Estimate (Sonnet cold, warm; Haiku) |
| --- | --- | --- | --- | --- | --- | --- |
| Brightside Homes count | 3 | 0.0344 | 0.0163 | 0.0018 | 0.0009 | 0.035, 0.020; 0.002 |
| Next Holiday in Colombia | 2 | 0.0231 | 0.0049 | 0.0013 | 0.0004 | 0.022, 0.008; 0.001 |
| 2 days of annual leave | 3 | 0.0291 | 0.0111 | 0.0016 | 0.0008 | 0.035, 0.020; 0.002 |

- The estimates hold. Each reply took 3 to 5 seconds.
- The system prompt is 1,390 tokens. The 16 definitions are about 5,600, or 350 each, not 250.
- A cold first call costs 2 cents on Sonnet for the definitions and prompt alone.
- **A 25-row page of Workers is 8 KB and 4,029 tokens**: about 2 bytes a token, not 4. So 32 KB is about 16,000 tokens, not 8,000.

### Haiku's long-context rate

Not answered by a live call. One Haiku call of 170,655 input tokens came back with ordinary usage and nothing to mark a different rate. Anthropic's pricing page charges five times every rate for a Haiku 5.5 request over 100,000 tokens, cache reads and writes counted, but says Bedrock prices independently, and AWS's page couldn't be read for it.

Cost Explorer will show it once the day's usage lands. Haiku's usage here on 2026-12-18 is $0.088 at standard rates, or about $0.18 if the long call was charged five times.

# Can an External App hear Nudges from the platform's Realtime?

Research for the Entities v1 map. Entities is an External App (`external/entities/`, built as Holidays is). Its pages could refetch when a Legal Entity changes, or when its Copy of an Account changes, as Platform Apps' pages do ([ADR 0016](../adr/0016-pages-hear-nudges-over-realtime-each-app-nudging-its-own.md)). Holidays has no Nudges, and `platformLinks()` returns no `Realtime` links. This note collects the facts and the options. It decides nothing.

Sources: this repo at `cc2e9ec` (main); the accepted ADRs 0041–0043 on `origin/docs/entities-events-adrs` (commit `b913361`); SST 4.17.2's platform source, which both `package.json` files pin (`.sst/platform/src/components/aws/realtime.ts`); and the AWS IoT Core docs.

## Short answer

Yes. The platform needs no new AWS resource beyond a few SSM parameters, and no new IAM principal. Today it works for no part of the question. Five changes would make it work:

1. The platform publishes four values to SSM, as it already publishes the Bus's: the IoT endpoint, the authoriser's name, the topic prefix, and `NudgesSecret` as a `SecureString`.
2. Entities is added to `nudgingApps` in `@poc/nudge`, so the platform's authoriser admits a token for `entities`.
3. `NudgeForwarder` also forwards `poc.entities`.
4. Entities' own subscriber gets `iot:Publish` on its topic alone.
5. `@poc/nudge` joins `PACKAGES` in `scripts/pack-poc.ts`.

Isolation behaves as it does for a Platform App. The e2e stub's MQTT broker isn't vendored, so Entities' e2e can't hear Nudges unless the broker moves into `@poc/stub`.

## What exists today

- **One `Realtime` per stage** (`infra/realtime.ts`). It is an `sst.aws.Realtime("Realtime")` with an authoriser at `packages/nudge/handlers/authorizer.handler`, which links `Nudges` and `NudgesSecret` and is `dev: false`. It also declares:
  - `Nudges`, an `sst.Linkable` with `topicPrefix: poc/<stage>`;
  - `NudgesSecret`, an `sst.Linkable` around a `random.RandomPassword` (64 characters);
  - `NudgeForwarder`, a `bus.subscribe` on `source: [accountSource, workerSource]` that is `dev: false` and has `retries: 0`.
  - `nudgeLinks.server` is `[realtime, nudges, nudgesSecret]` and `nudgeLinks.publisher` is `[realtime, nudges]`.
- **What SST's `Realtime` gives a link** (`realtime.ts`, `getSSTLink`): `endpoint` and `authorizer` as properties, and `include: permission({ actions: ["iot:Publish"], resources: ["*"] })`.
  - The endpoint comes from `iot.getEndpointOutput({ endpointType: "iot:Data-ATS" })`, one per account and Region.
  - The authoriser is an `iot.Authorizer` with `signingDisabled: true`. SST doesn't set its name, so Pulumi generates it (`${name}Authorizer` plus a suffix) and nothing outside the platform can derive it.
  - The handler Lambda has `iot:*` on `*`, and a `lambda.Permission` lets `iot.amazonaws.com` invoke it.
- **Tokens** (`packages/nudge/src/server/token.ts`) look like `<payload>.<signature>`. The payload is `{ app, exp }` in base64url, with a 15-minute `exp`. The signature is HMAC-SHA256 with the stage's secret. `verifyToken` throws unless `isNudgingApp(app)`.
- **The authoriser** (`authorizer.ts`) grants subscribe on `topicFor(prefix, app)` alone, never publish, and disconnects after an hour. It is written in the platform's own `@poc/nudge` and deployed by the platform.
- **`nudgingApps = ["worker", "account", "home"]`** and **`nudgeKinds = ["worker", "account"]`** (`packages/nudge/src/index.ts`). Account's Legal Entities tab will add a `legal-entity` kind (map decision, "What does Account's Legal Entities tab look like?").
- **`kindBySource`** maps `source` to a kind that is also the App: `satisfies Record<Event["source"], NudgeKind & NudgingApp>`. The forwarder assumes the owning App and the kind share one name (`forwarder.ts`: `return { app: kind, nudge: { kind, id } }`).
- **The token route** is `nudgeTokenLoader(app)` (`react-router.server.ts`). It mints a token for a live Session only, through the vendored `@poc/auth`'s `getUser`. It answers 404 when the `Realtime`, `Nudges` or `NudgesSecret` link is missing, and the client then stops without connecting (`packages/nudge/README.md`, "Things the code won't tell you").
- **Links are read defensively** (`links.ts`): `"Realtime" in Resource` and so on, typed by hand rather than by `sst-env.d.ts`. So links rebuilt under the same names, with the same property names, work unchanged. This is the same trick `platformLinks()` and `platformBus()` use (ADR 0025).
- **The platform publishes nothing about Realtime.**
  - `infra/platform.ts` publishes the Bus's name and ARN on every stage.
  - It publishes the shared links (`Auth0`, `SignOutRecord`, `ImpersonationRecord`, `ImpersonationLookup`) on the stages with sign-in.
  - It publishes the network on deployed stages, and FGA on stages with Auth0 FGA.
  - `platformLinks()` returns only the shared links, and Holidays links no Nudges.
- **Precedent for a secret over SSM.** `ImpersonationLookup.clientSecret` is published as a `SecureString` (`platformLinkShapes` in `packages/auth/src/infra.ts`: "A property whose name ends in `Secret` is published as a `SecureString`"). ADR 0025 records the cost: "a `SecureString` read through Pulumi lands in plain text in the reader's state".

## 1. Subscribing Entities' pages to `poc/<stage>/entities`

| Needs                               | Today                                                                                                                                                                                                                                        | Change                                                                                                                                                                                                                                                                                                                                                                                  | New AWS resource or IAM principal?                         |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| IoT endpoint                        | Not published. An External App could look it up itself (`aws.iot.getEndpointOutput({ endpointType: "iot:Data-ATS" })`, since it deploys in the same account and Region).                                                                     | Publish it, or have the helper look it up. Publishing keeps a single source of truth.                                                                                                                                                                                                                                                                                                   | An SSM parameter if published (see below). Otherwise none. |
| Authoriser name                     | Not published, and generated at deploy, so it can't be derived.                                                                                                                                                                              | Publish it.                                                                                                                                                                                                                                                                                                                                                                             | An SSM parameter.                                          |
| Topic prefix (`poc/<stage>`)        | Not published. It can be derived from the stage, but `infra/realtime.ts` is where it's defined.                                                                                                                                              | Publish it.                                                                                                                                                                                                                                                                                                                                                                             | An SSM parameter.                                          |
| Token-signing secret                | `NudgesSecret`, linked only to the platform's servers and the authoriser.                                                                                                                                                                    | Publish it as a `SecureString` (the `ImpersonationLookup.clientSecret` precedent). It lands in plain text in Entities' Pulumi state (ADR 0025). Whoever holds it can mint a token for any nudging App's topic, but a Nudge is only `{ kind, id }`.                                                                                                                                      | An SSM parameter (`SecureString`).                         |
| The authoriser admitting `entities` | `verifyToken` refuses any App not in `nudgingApps`, so a token for `entities` is refused.                                                                                                                                                    | Add `"entities"` to `nudgingApps` in `@poc/nudge`, which is the platform's to deploy. The authoriser is `dev: false`, so the platform's `qa` deploy, or a restart of `npm run dev` on a personal stage, must happen before Entities' first connection. Entities' vendored snapshot must also come from a commit that includes `entities`, because `mintToken` is typed by `NudgingApp`. | None. It is code in an existing Lambda.                    |
| Browser connecting                  | The browser connects over `wss://<endpoint>/mqtt?x-amz-customauthorizer-name=<authorizer>` with the token as the MQTT password. IoT authorisers are account-level, so a page served from another SST app can name the platform's authoriser. | None.                                                                                                                                                                                                                                                                                                                                                                                   | None. Browsers need no IAM.                                |
| Entities' token route               | —                                                                                                                                                                                                                                            | `route("nudges/token", …)` with `nudgeTokenLoader("entities")`, plus the rebuilt `Realtime`, `Nudges` and `NudgesSecret` links on Entities' site.                                                                                                                                                                                                                                       | None. A Linkable is not an AWS resource.                   |

**What publishing would look like**, by analogy with the Bus:

- Parameter names in `@poc/auth/infra`, for example `/poc/<stage>/platform/realtime/endpoint`, `…/realtime/authorizer`, `…/nudges/topic-prefix` and `…/nudges-secret/secret`. A property named `secret` doesn't end in `Secret`, so `platformParameterValues`' `SecureString` rule needs a name like `nudgesSecret`, or an explicit type.
- `aws.ssm.Parameter`s written in `infra/platform.ts`.
- A helper in `@poc/auth/platform-links`, for example `platformNudges({ stage })`. It would return `Realtime`, `Nudges` and `NudgesSecret` as `sst.Linkable`s with the platform's property names, so the vendored `@poc/nudge` reads them unchanged.
- `platformLinks()` itself can't be reused. It turns every non-empty grant into a DynamoDB table permission.

**Which stages:** `Realtime` exists on every stage. These parameters can go out wherever `publishBus()` goes, or only on the stages with sign-in, alongside `publish()`, since Entities, like Holidays, runs only under `sst dev` and on `qa`.

**The contract grows** (ADR 0024, `packages/frame/README.md` "Deploy-time"). It gains the new parameter names and what the helper returns. It also gains the token format, which the platform's live authoriser verifies against tokens minted by Entities' vendored `mintToken`, and the topic layout. All of these are additive, so they move no Contract floor. Later changes to the token must go by expand and contract, because a stale snapshot mints the old format.

## 2. Publishing Nudges

### As the Owning App (Legal Entity Events, `poc.entities`)

ADR 0016 has Owning Apps nudged by a forwarder on the Bus, after the commit, and never by the write itself. ADR 0042 has Entities announce through an outbox, so its Events reach the platform's Bus.

- **A. The platform's `NudgeForwarder` also takes `poc.entities` (fits ADR 0016).**
  - It adds `entitiesSource` to the pattern in `infra/realtime.ts`.
  - It adds a record-id reader for the Legal Entity Event shape. The shape is in `@poc/events` already, per ADR 0041.
  - It maps `poc.entities` to app `entities` and kind `legal-entity`. That breaks the `app === kind` assumption, so `kindBySource` becomes a `source → { app, kind }` map and `forwardedNudge` returns both.
  - **No new resource**: it changes the existing rule's pattern and the existing Lambda's code. It runs in AWS (`dev: false`), so an Isolated Entities hears its own writes, as a Platform App does.
  - On stages without Entities, it publishes to a topic nobody subscribes to, which is harmless.
- **B. Entities' own `EntitiesSubscriber` (ADR 0041) also matches its own source and nudges.** This adds no new resource beyond the rule ADR 0041 already brings, only a wider pattern. Its drawbacks:
  - It runs only under Entities' `sst dev`, so Isolation hears no Nudges for Entities' own records.
  - Its retries and its `EntitiesFailedEvents` queue now also cover Nudges, which are best effort.
  - It departs from ADR 0016's single forwarder.
- **C. A `NudgeForwarder` of Entities' own**, using `sst.aws.Bus.subscribe(name, busArn, …)`. **This needs a new Lambda, an IAM role (a new principal), an EventBridge rule and a `lambda.Permission`.** It duplicates A. Not recommended.
- **D. The outbox drain and the sweep nudge after publishing.** This needs no rule. But it puts Nudges on the write path, which ADR 0016 avoids ("writes don't publish Nudges themselves, so their latency is unchanged", `packages/nudge/README.md`). The sweep would also need `iot:Publish`.

### As a Receiver (after its Copy of an Account changes)

- `EntitiesSubscriber` (ADR 0041) calls `applyToCopy`. When that returns changed, it nudges its own topic with kind `account`, using `bestEffort(realtimeNudger())`, as Account's `receive.server.ts` does. The `account` kind already exists.
- **It needs the publisher links**: the rebuilt `Realtime` (endpoint and authoriser) and `Nudges` (prefix), but never the secret.
- **The grant.** SST's own `Realtime` link grants `iot:Publish` on `*`. The helper should grant `iot:Publish` only on `arn:aws:iot:eu-west-2:<account>:topic/poc/<stage>/entities` (<https://docs.aws.amazon.com/iot/latest/developerguide/iot-action-resources.html>), a tighter grant than the platform gives its own subscribers.
- That grant is a **policy statement on the subscriber's role, which ADR 0041 already brings. It adds no new principal.** It is the same review rule ADR 0025 and ADR 0028 apply to `platformBus()`: Nudges go out only through the helper, and only from what nudges.
- **The network.** On deployed stages, the subscriber sits in the platform's private subnets (ADR 0026). It reaches the IoT data endpoint over HTTPS through the platform's NAT, as `HolidaysSync` reaches EventBridge. `realtimeNudger` uses one attempt with a 300 ms connection timeout and a 600 ms request timeout, and fails silently.
- **Under `sst dev`**, the subscriber runs on the laptop and publishes with the developer's credentials, as the platform's subscribers do (`docs/development.md`, Nudges).

## 3. `@poc/nudge` as a vendored package

| Today                                                                                                                                                                                                                                 | Change                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| It is not in `PACKAGES` (`scripts/pack-poc.ts`: frame, chrome, auth, ui, db, history, events, fga, stub).                                                                                                                             | Add `"nudge"`.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `packages/nudge/package.json` has no `files` list, unlike `@poc/events` (`"files": ["src", "!src/**/*.test.ts"]`), so `npm pack` would ship the tests, `handlers/` and the config.                                                    | Add `files` covering `src` without the tests. `handlers/` is the platform's own and can stay out.                                                                                                                                                                                                                                                                                                                               |
| Its dependencies are `@poc/auth` and `@poc/events` (both vendored already, and pinned to the snapshot's version by `pack-poc`), `@aws-sdk/client-iot-data-plane`, `mqtt`, `sst` and `zod`. React and React Router are optional peers. | Entities installs `mqtt` and `@aws-sdk/client-iot-data-plane` through the tarball's dependencies. `mqtt` loads lazily, in the browser only.                                                                                                                                                                                                                                                                                     |
| It isn't on `@poc/frame`'s contract list.                                                                                                                                                                                             | The parts the live platform and a stale snapshot share join the list: the token format, `topicFor`, the grant URL's query parameter, and the publisher and server link shapes. The Nudge shape on Entities' own topic is Entities' own, except for whatever the platform's forwarder publishes there under option A. So a kind the forwarder sends must already be in Entities' snapshot, or the client's `safeParse` drops it. |

## 4. Isolation and e2e

- **Isolation (ADR 0006).** `npm run dev:isolated` is `sst shell --target <Site>`, which hands over the links from the last `sst dev` deploy. With the rebuilt links, an Isolated Entities connects to the personal stage's real IoT through the deployed authoriser, exactly as an Isolated Platform App does (`docs/development.md`, Nudges).
  - **Its own records:** under option A it hears them, because the outbox publishes to the real Bus and `NudgeForwarder` runs in AWS. Under options B, C or D (C only if `dev` is left on), it doesn't, without `sst dev`.
  - **Its Copies:** never, because Isolation receives no Events (ADR 0041, Consequences). The platform's Apps have the same limit.
  - **Order:** the personal stage's platform `sst dev` must have deployed the authoriser change and the parameters first. Otherwise the token is refused, or `platformNudges()` fails the deploy, as `platformBus()` does with "no platform stage".
- **e2e (ADR 0029).** The MQTT broker is `packages/e2e/stub/nudges.ts` (aedes plus `ws`, with publishing refused for browsers, answering `POST /topics/{topic}`). It belongs to the platform's e2e, **not to `@poc/stub`**, which has only the OIDC provider, the records and the Impersonation lookup (`packages/stub/README.md`).
  - Holidays' `e2e/stub.ts` fakes nothing more, because "Holidays in Isolation hears no Events and sends none".
  - **Without Nudge links** in Entities' e2e config, the token route answers 404 and the page renders without connecting. That is the cheapest path, and it is consistent with ADR 0029: "An External App's e2e covers only what Isolation can do".
  - **To test Nudges in Entities' e2e**, the broker would move into `@poc/stub` (for example `@poc/stub/nudges`, with `aedes` and `ws` as its dependencies), and Entities' config would fake the `Realtime`, `Nudges` and `NudgesSecret` links as `packages/e2e/stub/config.ts` does. With no Bus in Isolation, there's nothing to forward, so a test could only post a hand-made Nudge. This is low value. `@poc/stub` isn't on the contract list, so moving the broker is unconstrained.
  - **The platform's e2e** can cover option A's forwarding of `poc.entities` with a hand-made Event through its existing `forward` step, as it covers Holidays' `Sync finished` (`packages/e2e/README.md`, Events).
- **`npm test`**: `memoryNudger` and the fake connection need no AWS, as today.

## Needs the user's go-ahead (new AWS resources or IAM principals)

- **New SSM parameters in the platform's `infra/platform.ts`** (`aws.ssm.Parameter`, about four per stage, one of them a `SecureString`). They are the same kind of resource as the published Bus parameters, but they are new resources.
- **Option C only**: Entities' own forwarder Lambda, with **a new IAM role**, an EventBridge rule on the platform's Bus and a `lambda.Permission`. Options A, B and D avoid it.
- **Not new**:
  - `iot:Publish` on Entities' topic, attached to the subscriber role ADR 0041 already brings;
  - adding `poc.entities` to `NudgeForwarder`'s existing rule;
  - `entities` in `nudgingApps`;
  - the rebuilt links, which are Linkables;
  - the browser's connection, which uses the existing account-level authoriser.

## Open questions for the grilling

1. Do Entities' pages hear Nudges in v1 at all? The map leaves it open. Without them, the page refreshes only on navigation, as Holidays' pages do.
2. How does the platform's `NudgeForwarder` learn of `poc.entities` (option A), against the alternatives?
3. Does `NudgesSecret` cross to External Apps as a `SecureString`, given ADR 0025's plain-text-in-state cost? The alternative is a per-App secret, which the authoriser would then have to look up, with more machinery.
4. Do the parameters go on every stage, as the Bus's do, or only on the stages with sign-in?
5. Does `@poc/stub` gain the MQTT broker, or does Entities' e2e stay without Nudges?
6. Does adding `entities` to `nudgingApps` become a standing part of an External App's Admission (ADR 0023)?

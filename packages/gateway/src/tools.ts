import type { CallToolResult, Tool } from "@modelcontextprotocol/server";
import type { JWTPayload } from "jose";

import { signGatewayCredential } from "@poc/auth/core/gateway-credential";
import type { MaintenanceReader } from "@poc/auth/maintenance";
import { appLabel } from "@poc/chrome/apps";
import { fitToLog, resultBytes, resultLimitBytes, rowCount } from "@poc/tools";
import {
  type AppTools,
  noLongerOffered,
  tooLargeSentence,
  type ToolOutcome,
  type Unanswered,
  unansweredSentence,
} from "@poc/tools/client";
import {
  type CredentialFor,
  loggedAs,
  offeredName,
  type OfferedTool,
  toolGatherer,
} from "@poc/tools/gather";

import { type CallRefusal, refusalText } from "./call-gate.ts";
import { withFullLinks } from "./links.ts";
import type { LogLine, ToolCallLine } from "./log.ts";
import type { TokenSwap } from "./swap.ts";

/** How long a call waits for its App, in ms, as the Assistant's do. */
const callWaitMs = 20_000;

/** Who's calling: an External agent as a User, by its checked token. */
export interface Caller {
  token: string;
  claims: JWTPayload & { sub: string };
  /** The External agent, by its client id at Auth0. */
  agent: string;
}

export interface GatewayToolsOptions {
  /** The Apps that offer Tools, by slug, in the order they're offered. */
  apps: readonly string[];
  /** How the Apps are reached. */
  client: AppTools;
  /** The gateway's signing key (PKCS8, PEM), and the stage it signs for. */
  signer: { privateKey: string; stage: string };
  /** The Shell's address, which the Tools' links are on. */
  shellUrl: string;
  /** The Maintenance switch: under the suite's entry nothing is asked. */
  maintenance: MaintenanceReader;
  /** Leaves out every Tool whose results carry Holidays' data. */
  withoutHolidays?: boolean;
  /** How long the Apps are waited for, in ms: for a list, and for a call. */
  waits?: { listMs?: number; callMs?: number };
}

/** What one call came to: what the External agent is told, and the log's part. */
type Answer = { told: CallToolResult } & Pick<ToolCallLine, "outcome" | "rows">;

/** A tool error, never a protocol one, so the External agent can explain it. */
const failed = (text: string, outcome: string): Answer => ({
  told: { isError: true, content: [{ type: "text", text }] },
  outcome,
});

const unswapped =
  "The call was refused because this Connection couldn’t be confirmed with the product’s sign-in just now. Nothing was looked up. Try again in a few minutes. If it keeps happening, the User should disconnect and connect again.";

const downForMaintenance =
  "Everything is down for maintenance, so the call was refused and nothing was looked up. Try again later.";

/** The Apps' Tools as every External agent gets them (ADR 0101). */
export function gatewayTools({
  apps,
  client,
  signer,
  shellUrl,
  maintenance,
  withoutHolidays = false,
  waits: { listMs, callMs = callWaitMs } = {},
  swap,
  refusalOf,
  overLimit,
  log,
}: GatewayToolsOptions & {
  swap: TokenSwap;
  /** Why a User may not call a Tool, if they may not. */
  refusalOf: (claims: JWTPayload) => Promise<CallRefusal | undefined>;
  /** Counts a User's call, and says so if it's one too many. */
  overLimit: (sub: string) => Promise<string | undefined>;
  log: (line: LogLine) => void;
}) {
  // One for each App, so a call waits for its own App's list alone.
  const gatherers = new Map(
    apps.map((app) => [
      app,
      toolGatherer({
        caller: "The gateway",
        offersRefused: true,
        apps: [app],
        client,
        waitMs: listMs,
        log: (message) => log({ event: "tool_dropped", message }),
        logUnlisted: (entry) => log({ event: "tool_list", ...entry }),
      }),
    ]),
  );

  const swapFor = ({ token, claims }: Caller) => swap(token, claims.exp ?? 0);

  /** Signs for one call to one App, over the swapped token (ADR 0101). */
  const credentialOf =
    (caller: Caller): CredentialFor =>
    async (app) => {
      const accessToken = await swapFor(caller);
      if (!accessToken) return { kind: "unavailable" };
      try {
        const credential = await signGatewayCredential({
          ...signer,
          app,
          accessToken,
        });
        return { kind: "credential", credential };
      } catch (error) {
        const { name } = error as Error;
        log({ event: "credential_unsigned", app, error: name });
        return { kind: "unavailable" };
      }
    };

  const isOffered = (tool: OfferedTool) =>
    !tool.acts && !(withoutHolidays && tool.carriesHolidays);

  const gather = (
    app: string,
    caller: Caller,
    credentialFor = credentialOf(caller),
  ) => gatherers.get(app)!.gather(credentialFor, caller.claims.sub);

  /** Asks `app` to run `tool`, and never to `propose` or `do`: no step is sent. */
  async function run(
    app: string,
    tool: string,
    input: unknown,
    caller: Caller,
  ): Promise<Answer> {
    const issued = await credentialOf(caller)(app);
    if (issued.kind === "unavailable") return failed(unswapped, "unswapped");
    const outcome = asReading(
      await client.run(
        app,
        { name: tool, input },
        issued.credential,
        AbortSignal.timeout(callMs),
      ),
    );
    if (outcome.kind === "result") {
      const { result } = outcome;
      if (resultBytes(result) > resultLimitBytes) {
        return failed(tooLargeSentence, "too_large");
      }
      const text = JSON.stringify(withFullLinks(result, shellUrl));
      return {
        told: { content: [{ type: "text", text }] },
        outcome: "result",
        rows: rowCount(result),
      };
    }
    if (outcome.kind === "refusal") {
      const { reason, message } = outcome.refusal;
      return failed(message, reason);
    }
    // The list this server holds is behind the App's.
    if (outcome.kind === "no_such_tool") gatherers.get(app)!.askAgain(app);
    return unanswered(app, outcome);
  }

  async function answer(
    name: string,
    app: string | undefined,
    input: unknown,
    caller: Caller,
  ): Promise<Answer> {
    // One App's Maintenance is for that App to answer.
    if (await maintenance.shell()) {
      return failed(downForMaintenance, "suite_maintenance");
    }
    const refusal = await refusalOf(caller.claims);
    if (refusal) return failed(refusalText[refusal], refusal);
    const tooMany = await overLimit(caller.claims.sub);
    if (tooMany) return failed(tooMany, "over_limit");

    if (!app) return failed(noLongerOffered, "not_offered");
    // First, so that its time isn't taken out of the wait for the App's list,
    // nor its failure put down to the App.
    if (!(await swapFor(caller))) return failed(unswapped, "unswapped");
    const { tools, leftOut, inMaintenance, noAccess } = await gather(
      app,
      caller,
    );
    const tool = tools.find((each) => each.name === name);
    if (tool && isOffered(tool)) return run(app, tool.tool, input, caller);
    if (!leftOut.includes(app)) return failed(noLongerOffered, "not_offered");
    // Nobody knows what the App offers, so whether it has this Tool.
    if (noAccess?.includes(app)) {
      return unanswered(app, { kind: "not_permitted" });
    }
    return inMaintenance?.includes(app)
      ? unanswered(app, { kind: "maintenance" })
      : failed(unansweredSentence(appLabel(app), unlisted), "unlisted");
  }

  return {
    /** Every Tool on offer: the same list whoever asks, each only reading. */
    async list(caller: Caller): Promise<Tool[]> {
      const shut = await maintenance.shell();
      // First, as for a call. Without it, what's known is still offered.
      if (!shut) await swapFor(caller);
      const gathered = await Promise.all(
        // Without a credential no App is asked.
        apps.map((app) => gather(app, caller, shut && uncredentialed)),
      );
      // An empty list would read as there being no Tools.
      if (shut && gathered.every(({ leftOut }) => leftOut.length > 0)) {
        throw new Error(downForMaintenance);
      }
      return gathered
        .flatMap(({ tools }) => tools)
        .filter(isOffered)
        .map(({ name, description, input }) => ({
          name,
          description,
          inputSchema: input as Tool["inputSchema"],
          annotations: { readOnlyHint: true },
        }));
    },

    /** Runs the Tool offered as `name`, if the User may, and logs the call. */
    async call(
      name: string,
      input: unknown,
      caller: Caller,
    ): Promise<CallToolResult> {
      const started = performance.now();
      const app = apps.find((each) => name.startsWith(offeredName(each, "")));
      const { told, ...came } = await answer(name, app, input, caller);
      const tool = app ? name.slice(offeredName(app, "").length) : name;
      log({
        event: "tool_call",
        sub: caller.claims.sub,
        agent: caller.agent,
        ...(app && { app }),
        // The External agent's own words, unless they're a name.
        tool: fitToLog(tool) ? tool : "unnamed",
        ms: Math.round(performance.now() - started),
        ...came,
      });
      return told;
    },
  };
}

const uncredentialed: CredentialFor = async () => ({ kind: "unavailable" });

const unlisted: Unanswered = { kind: "unavailable", why: "network" };

/** What the External agent is told of an App that gave no answer, and the log. */
const unanswered = (app: string, not: Unanswered): Answer =>
  failed(unansweredSentence(appLabel(app), not), loggedAs(not));

/**
 * `outcome` as a Tool that only reads can have it: one its App has since
 * made act is no longer offered, and a proposal from one makes no sense.
 */
function asReading(
  outcome: ToolOutcome,
): Exclude<ToolOutcome, { kind: "proposal" }> {
  if (outcome.kind === "proposal") {
    return { kind: "unavailable", why: "unreadable" };
  }
  if (outcome.kind === "refusal" && outcome.refusal.reason === "invalid_call") {
    return { kind: "no_such_tool" };
  }
  // Only the wait's own end aborts a call.
  return outcome.kind === "unavailable" && outcome.why === "aborted"
    ? { kind: "unavailable", why: "timeout" }
    : outcome;
}

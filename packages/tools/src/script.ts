// `@poc/tools/script`: runs one of an App's Tools as a given User, without
// the Shell, the credential or HTTP, and prints what the Shell would get
// and its size. The App's own script gives it the local database and the
// local FGA store.

import { randomUUID } from "node:crypto";

import type { User } from "@poc/auth/react-router.server";
import type { Asker } from "@poc/fga";

import { resultLimitBytes, stepOf } from "./envelope.ts";
import type { AnyTool } from "./tool.ts";
import { toolsAs } from "./as-user.ts";

const number = new Intl.NumberFormat("en-GB");

const usage = "<tool> ['<input as JSON>'] [--step propose|do] --as <email>";

/** {@link usage}, or undefined if it isn't that. */
function parse(argv: string[]) {
  const as = argv.indexOf("--as");
  const email = as === -1 ? undefined : argv[as + 1];
  const before = as === -1 ? argv : argv.slice(0, as);
  const flag = before.indexOf("--step");
  const step = flag === -1 ? undefined : stepOf(before[flag + 1]);
  const [name, json, ...rest] = flag === -1 ? before : before.slice(0, flag);
  if (!name || !email || rest.length > 0) return undefined;
  if (flag !== -1 && (!step || before.length !== flag + 2)) return undefined;
  try {
    return {
      name,
      email,
      step,
      input: json === undefined ? {} : (JSON.parse(json) as unknown),
    };
  } catch {
    return undefined;
  }
}

/** What {@link runToolScript} runs a Tool with. */
interface ToolScript<Context> {
  slug: string;
  tools: readonly AnyTool<Context>[];
  argv: string[];
  asker: (email: string) => Asker;
  context: (user: User, asker: Asker) => Context | Promise<Context>;
  print?: (line: string) => void;
}

/**
 * An App's `npm run tool`: {@link runToolScript} on the process's own
 * arguments, its answer the exit code. An error is printed and exits 1,
 * and `close` (the App's database, say) is called either way.
 */
export async function toolScript<Context>({
  close,
  ...script
}: Omit<ToolScript<Context>, "argv"> & {
  close: () => Promise<void>;
}): Promise<void> {
  try {
    process.exitCode = await runToolScript({
      ...script,
      argv: process.argv.slice(2),
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await close();
  }
}

/**
 * Runs the Tool `argv` names, with the input it gives, as the User whose
 * email follows `--as`: through the tool gate, the input's check and the
 * output's stripping, as the running endpoint does: a Tool that acts, at
 * the step that follows `--step`. At `do` it proposes first, prints what
 * it would do, then really does it, under a key of its own making. FGA
 * knows a User by their email, so that's all it takes: their id is made
 * up, and their name is their email.
 *
 * `asker` gives the User's asker, and `context` what the App hands its
 * Tools for them. Prints the answer and its size in bytes with `print`,
 * and returns the exit code: 0 for a result or a refusal.
 */
export async function runToolScript<Context>({
  slug,
  tools,
  argv,
  asker: askerFor,
  context,
  print = console.log,
}: ToolScript<Context>): Promise<number> {
  const names = tools.map((tool) => tool.name).join(", ");
  const call = parse(argv);
  if (!call) {
    print(`Usage: ${usage}`);
    print(`${slug}'s Tools: ${names}`);
    return 1;
  }
  const { name, email, input, step } = call;
  const user = { id: `script|${email}`, name: email, email };
  const asker = askerFor(email);
  const as = toolsAs({
    slug,
    tools,
    asker,
    context: await context(user, asker),
  });
  let ran = await as.run(name, input, { step: step && "propose" });
  if (step === "do" && ran.status === 200 && "proposal" in ran) {
    print(JSON.stringify({ proposal: ran.proposal }, null, 2));
    ran = await as.run(name, input, {
      step,
      key: randomUUID(),
      fingerprint: ran.proposal.fingerprint,
    });
  }

  if (ran.status !== 200) {
    const why = {
      403: `${email} may not use ${slug}'s Tools (can_use_tools on app:${slug}).`,
      404: `${slug}'s Tools are ${names}.`,
      503: "FGA didn't answer. If the model has changed, run npm run fga:dev.",
    }[ran.status];
    print(`${name} answered ${ran.status}: ${why}`);
    return 1;
  }
  if ("refusal" in ran) {
    print(JSON.stringify({ refusal: ran.refusal }, null, 2));
    print(`${name} answered 200, a refusal.`);
    return 0;
  }
  if ("proposal" in ran) {
    print(JSON.stringify({ proposal: ran.proposal }, null, 2));
    print(`${name} answered 200, what it would do.`);
    return 0;
  }
  print(JSON.stringify({ result: ran.result }, null, 2));
  print(
    `${name} answered 200: ${number.format(ran.bytes)} bytes of the ${number.format(resultLimitBytes)} a result may be${ran.bytes > resultLimitBytes ? ", so the Shell would refuse it as too much" : ""}.`,
  );
  return 0;
}

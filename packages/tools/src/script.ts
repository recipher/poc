// `@poc/tools/script`: runs one of an App's Tools as a given User, without
// the Shell, the credential or HTTP, and prints what the Shell would get
// and its size. The App's own script gives it the local database and the
// local FGA store.

import type { User } from "@poc/auth/react-router.server";
import type { Asker } from "@poc/fga";

import type { AnyTool } from "./tool.ts";
import { toolsAs } from "./testing.ts";

/**
 * The most bytes of one result the Shell hands the model: a larger one is
 * refused as too much.
 */
export const resultLimitBytes = 16 * 1024;

const number = new Intl.NumberFormat("en-GB");

/** `<tool> ['<input as JSON>'] --as <email>`, or undefined if it isn't that. */
function parse(argv: string[]) {
  const as = argv.indexOf("--as");
  const email = as === -1 ? undefined : argv[as + 1];
  const [name, json, ...rest] = as === -1 ? argv : argv.slice(0, as);
  if (!name || !email || rest.length > 0) return undefined;
  try {
    return { name, email, input: json === undefined ? {} : JSON.parse(json) };
  } catch {
    return undefined;
  }
}

/**
 * Runs the Tool `argv` names, with the input it gives, as the User whose
 * email follows `--as`: through the tool gate, the input's check and the
 * output's stripping, as the running endpoint does. FGA knows a User by
 * their email, so that's all it takes: their id is made up, and their name
 * is their email.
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
}: {
  slug: string;
  tools: readonly AnyTool<Context>[];
  argv: string[];
  asker: (email: string) => Asker;
  context: (user: User, asker: Asker) => Context | Promise<Context>;
  print?: (line: string) => void;
}): Promise<number> {
  const names = tools.map((tool) => tool.name).join(", ");
  const call = parse(argv);
  if (!call) {
    print("Usage: <tool> ['<input as JSON>'] --as <email>");
    print(`${slug}'s Tools: ${names}`);
    return 1;
  }
  const { name, email, input } = call;
  const user = { id: `script|${email}`, name: email, email };
  const asker = askerFor(email);
  const ran = await toolsAs({
    slug,
    tools,
    asker,
    context: await context(user, asker),
  }).run(name, input);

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
  print(JSON.stringify({ result: ran.result }, null, 2));
  print(
    `${name} answered 200: ${number.format(ran.bytes)} bytes of the ${number.format(resultLimitBytes)} a result may be${ran.bytes > resultLimitBytes ? ", so the Shell would refuse it as too much" : ""}.`,
  );
  return 0;
}

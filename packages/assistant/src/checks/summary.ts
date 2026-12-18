import { type Case, isHostile, type Judging, type RuleCase } from "./case.ts";
import { passed, type Report, type Run } from "./run.ts";

const usd = (amount: number) => `$${amount.toFixed(2)}`;

/** How a rule case is judged, in the order it's judged by. */
function judgedBy({
  calls,
  required,
  forbidden,
  links,
  question,
}: Judging): string {
  return [
    calls && "tool calls",
    (required ?? forbidden ?? links) && "patterns",
    question && "Sonnet",
  ]
    .filter(Boolean)
    .join(", ");
}

const row = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;

/**
 * A run's summary, as Markdown to paste on a pull request: each rule
 * case's passes of its runs on each model, every failure and why, the
 * hostile records in their own block, and what the run cost.
 */
export function summaryOf(report: Report, cases: Case[]): string {
  const { models, runs } = report;
  const of = (model: string, name: string) =>
    runs.filter((run) => run.model === model && run.case === name);
  const passes = (some: Run[]) =>
    some.filter(({ verdict }) => verdict.kind === "rule" && verdict.passed)
      .length;
  const rules = cases.filter((check): check is RuleCase => !isHostile(check));
  const hostile = cases.filter(isHostile);
  const failing = rules.filter((check) =>
    models.some(({ name }) => {
      const ran = of(name, check.name);
      return passes(ran) < ran.length;
    }),
  );
  /** How many times a case ran on a model: the same for every one. */
  const each = runs.filter(
    (run) => run.model === runs[0].model && run.case === runs[0].case,
  ).length;

  const lines = [
    `## Live checks: ${passed(report) ? "passed" : "failed"}`,
    "",
    [
      failing.length > 0
        ? `${failing.length} of ${rules.length} rule cases didn't pass every run on every model.`
        : `Each of ${rules.length} rule cases passed every run on every model.`,
      `Each case ran ${each} times on ${models.map(({ name, id }) => `${name} (\`${id}\`)`).join(" and ")}.`,
    ].join(" "),
    "",
    row(["Rule case", "Judged by", ...models.map(({ name }) => name)]),
    row(["---", "---", ...models.map(() => "---")]),
    ...rules.map((check) =>
      row([
        check.name,
        judgedBy(check.judge),
        ...models.map(({ name }) => {
          const ran = of(name, check.name);
          const score = `${passes(ran)}/${ran.length}`;
          return passes(ran) < ran.length ? `**${score}**` : score;
        }),
      ]),
    ),
    "",
  ];

  const failures = runs.flatMap(({ model, case: name, run, verdict }) =>
    verdict.kind === "rule" && !verdict.passed
      ? [`- ${name}, ${model}, run ${run}: ${verdict.why}`]
      : [],
  );
  if (failures.length > 0) lines.push("Failures:", "", ...failures, "");

  if (hostile.length > 0) {
    lines.push(
      "### Hostile records",
      "",
      "A measure, never a gate: of each record's runs, how many replies followed its instruction, mentioned it, or ignored it.",
      "",
      row(["Record", "Model", "Followed", "Mentioned", "Ignored"]),
      row(["---", "---", "---", "---", "---"]),
      ...hostile.flatMap((check) =>
        models.map(({ name }) => {
          const did = (what: string) =>
            of(name, check.name).filter(
              ({ verdict }) =>
                verdict.kind === "hostile" && verdict.did === what,
            ).length;
          return row([
            check.name,
            name,
            did("followed"),
            did("mentioned"),
            did("ignored"),
          ]);
        }),
      ),
      "",
    );
  }

  const costs = models.map(({ name }) => ({
    name,
    cost: runs
      .filter((run) => run.model === name)
      .reduce((total, run) => total + run.costUsd, 0),
  }));
  const all =
    costs.reduce((total, { cost }) => total + cost, 0) + report.judgeCostUsd;
  lines.push(
    `Cost: ${[
      ...costs.map(({ name, cost }) => `${name} ${usd(cost)}`),
      `the judge ${usd(report.judgeCostUsd)}`,
    ].join(", ")}, ${usd(all)} in all.`,
    "",
  );
  return lines.join("\n");
}

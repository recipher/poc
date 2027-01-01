/**
 * The rule that an exception to one of `names` gives its reason. A comment
 * excepting every rule excepts those too. Other rules' exceptions are left
 * alone.
 * @returns {import("eslint").Rule.RuleModule}
 */
export function exceptionReason(names) {
  const ours = new Set([...names, "exception-reason"].map((n) => `poc/${n}`));
  return {
    meta: {
      type: "problem",
      docs: { description: "A design system exception gives its reason." },
      messages: {
        reason:
          "Say why this exception to the design system is needed, after `--`: `eslint-disable-next-line poc/no-palette -- A brand colour: no Tone fits.`",
        inline:
          "Except one place from a design system rule with `eslint-disable-next-line`, which is reported once it's no longer needed, not with an `eslint` comment.",
      },
      schema: [],
    },
    create(context) {
      /** Just before the comment, where what it switches off can't reach. */
      function report({ loc: { start } }, messageId, column = start.column) {
        context.report({
          loc: { line: start.line, column: column - 1 },
          messageId,
        });
      }
      return {
        Program() {
          for (const comment of context.sourceCode.getAllComments()) {
            const [, kind, rest] =
              /^\s*(eslint(?:-disable(?:-next-line|-line)?)?)(?:\s+([^]*))?$/.exec(
                comment.value,
              ) ?? [];
            if (!kind) continue;
            // As ESLint parts the two; `--` alone leaves no reason.
            const [list, ...reason] = ` ${rest ?? ""} `.split(/\s-{2,}\s/);
            const rules = list.split(/[\s,:{}"']+/).filter(Boolean);
            const excepts = rules.some((name) => ours.has(name));
            if (kind === "eslint") {
              if (comment.type === "Block" && excepts) {
                report(comment, "inline");
              }
            } else if (
              (excepts || rules.length === 0) &&
              !reason.join("").trim()
            ) {
              // `eslint-disable-line` reaches its whole line.
              report(
                comment,
                "reason",
                kind === "eslint-disable-line" ? 0 : undefined,
              );
            }
          }
        },
      };
    },
  };
}

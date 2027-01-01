import { onImport } from "./imports.js";

/** React Router's and Next.js's packages, but not `next-themes`. */
const framework =
  /^(?:(?:react-router|react-router-dom|next)(?:\/|$)|@(?:react-router|next)\/)/;

/**
 * `@poc/ui`'s own rule: a config turns it on for that package, leaving out
 * its React Router entry point.
 * @type {import("eslint").Rule.RuleModule}
 */
export const noFramework = {
  meta: {
    type: "problem",
    docs: { description: "@poc/ui imports no framework." },
    messages: {
      framework:
        "@poc/ui works in every App, React Router or Next.js: take a link, a value or a callback as a prop. What needs React Router goes in @poc/ui/react-router.",
    },
    schema: [],
  },
  create(context) {
    return onImport((node, source) => {
      if (framework.test(source)) {
        context.report({ node, messageId: "framework" });
      }
    });
  },
};

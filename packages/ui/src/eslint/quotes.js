/**
 * JSX text only: string literals hold attributes and code as well as copy.
 * @type {import("eslint").Rule.RuleModule}
 */
export const typographicQuotes = {
  meta: {
    type: "suggestion",
    docs: { description: "Copy uses typographic quotes." },
    messages: {
      straight: "Copy uses typographic quotes: ’ and “ ”, not ' and \".",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXText(node) {
        if (/['"]/.test(node.value)) {
          context.report({ node, messageId: "straight" });
        }
      },
    };
  },
};

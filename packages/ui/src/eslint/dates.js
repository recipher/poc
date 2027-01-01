const formatters = new Set(["toLocaleDateString", "toLocaleTimeString"]);

/**
 * `toLocaleString` is left alone: it writes numbers as well.
 * @type {import("eslint").Rule.RuleModule}
 */
export const noDateFormat = {
  meta: {
    type: "problem",
    docs: { description: "Dates and moments are written by @poc/ui." },
    messages: {
      format:
        "Draw a moment with `Moment` from `@poc/ui/components/moment`, and write a date with `formatDate` from `@poc/ui/lib/date`, so every App's read the same.",
    },
    schema: [],
  },
  create(context) {
    function check(node, object, key) {
      const name = key.type === "Identifier" ? key.name : key.value;
      const fromIntl = object?.type === "Identifier" && object.name === "Intl";
      if (formatters.has(name) || (fromIntl && name === "DateTimeFormat")) {
        context.report({ node, messageId: "format" });
      }
    }
    return {
      MemberExpression(node) {
        if (node.computed && node.property.type !== "Literal") return;
        check(node, node.object, node.property);
      },
      "VariableDeclarator > ObjectPattern > Property"(node) {
        check(node, node.parent.parent.init, node.key);
      },
    };
  },
};

import { outcomes } from "./jsx.js";

const noMatch = /\b(?:No\b[^.?!]+|Nothing\b[^.?!]*)\bmatch(?:es)?\b/;

/** What only running it would tell stands as a gap in the sentence. */
const gap = "…";

/** What a string or template says, or nothing for anything else. */
function wordsOf(node) {
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  if (node.type === "TemplateLiteral") {
    return node.quasis.map(({ value }) => value.cooked).join(gap);
  }
  return undefined;
}

/**
 * Text a page shows: what's written between tags, and a string in braces or an
 * attribute. A string anywhere else may be a log or an error, so it's left alone.
 * @type {import("eslint").Rule.RuleModule}
 */
export const noMatchText = {
  meta: {
    type: "problem",
    docs: { description: "The empty state Pattern says that nothing matches." },
    messages: {
      refused:
        "The empty state Pattern holds this wording. Use `NoMatch` from `@poc/ui/patterns/empty-state`, which names the search and filters and offers to clear them.",
    },
    schema: [],
  },
  create(context) {
    function check(node, words) {
      if (noMatch.test(words)) context.report({ node, messageId: "refused" });
    }
    function checkValue(node) {
      for (const one of outcomes(node)) check(one, wordsOf(one) ?? "");
    }
    function checkChildren(node) {
      const words = node.children.map((child) =>
        child.type === "JSXText" ? child.value : gap,
      );
      check(node, words.join(""));
      for (const child of node.children) {
        if (child.type === "JSXExpressionContainer") checkValue(child);
      }
    }
    return {
      JSXElement: checkChildren,
      JSXFragment: checkChildren,
      JSXAttribute: ({ value }) => checkValue(value),
    };
  },
};

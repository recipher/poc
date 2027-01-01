import { attribute, nameOf, outcomes, text } from "./jsx.js";

/**
 * A rule reporting each element `refuses` picks out.
 * @returns {import("eslint").Rule.RuleModule}
 */
function elementRule(description, message, refuses) {
  return {
    meta: {
      type: "problem",
      docs: { description },
      messages: { refused: message },
      schema: [],
    },
    create(context) {
      return {
        JSXElement(node) {
          if (refuses(node)) {
            context.report({
              node: node.openingElement,
              messageId: "refused",
            });
          }
        },
      };
    },
  };
}

export const noRawTable = elementRule(
  "Tables are @poc/ui's.",
  "Use `Table` from `@poc/ui/components/table`, not `<table>`.",
  (node) => nameOf(node) === "table",
);

/** `@poc/ui`'s `Input` passes its `type` on, so it's read as well. */
function inputRule(type, use) {
  return elementRule(
    `An input of type "${type}" is @poc/ui's.`,
    `Use ${use}, not an input of type "${type}".`,
    (node) =>
      ["input", "Input"].includes(nameOf(node)) &&
      outcomes(attribute(node, "type")?.value).some(
        (value) => text(value) === type,
      ),
  );
}

export const noRawCheckbox = inputRule(
  "checkbox",
  "`Checkbox` from `@poc/ui/components/checkbox`",
);
export const noRawDateInput = inputRule(
  "date",
  "`DatePicker` from `@poc/ui/components/date-picker`",
);
export const noRawRadio = inputRule(
  "radio",
  "`RadioGroup` from `@poc/ui/components/radio-group`",
);

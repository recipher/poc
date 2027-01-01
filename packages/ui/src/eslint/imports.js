/**
 * The listeners for every form naming a module, each of which holds it in
 * `source`: `check` gets that string's node and its value.
 */
export function onImport(check) {
  function visit({ source }) {
    if (source?.type === "Literal") check(source, source.value);
  }
  return {
    ImportDeclaration: visit,
    ExportNamedDeclaration: visit,
    ExportAllDeclaration: visit,
    ImportExpression: visit,
    TSImportType: visit,
  };
}

/**
 * Its own rule, not `no-restricted-imports`, whose list a later config block
 * replaces.
 * @type {import("eslint").Rule.RuleModule}
 */
export const noWrappedImport = {
  meta: {
    type: "problem",
    docs: { description: "Apps use the libraries @poc/ui wraps through it." },
    messages: {
      sonner:
        "Show a toast with `toastSuccess`, `toastError` or `toastNotice` from `@poc/ui/components/sonner`, not `sonner`.",
      "radix-ui":
        "Use the component that wraps it in `@poc/ui/components`, not `radix-ui`.",
      cmdk: "Use `Combobox` from `@poc/ui/components/combobox`, or the parts in `@poc/ui/components/command`, not `cmdk`.",
      "react-day-picker":
        "Use `DatePicker` from `@poc/ui/components/date-picker`, or `Calendar` from `@poc/ui/components/calendar`, not `react-day-picker`.",
    },
    schema: [],
  },
  create(context) {
    return onImport((node, source) => {
      const [, name] =
        /^(sonner|cmdk|radix-ui|@radix-ui|react-day-picker)(?:\/|$)/.exec(
          source,
        ) ?? [];
      if (!name) return;
      context.report({
        node,
        messageId: name === "@radix-ui" ? "radix-ui" : name,
      });
    });
  },
};

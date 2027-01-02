/**
 * What `@poc/ui` exports with nothing to draw, each with its reason: an entry
 * of its `package.json`'s `exports`, or one file as `components/<name>`.
 */
export const exceptions: Record<string, string> = {
  "./lib/*": "Functions, types and data.",
  "./hooks/*": "Hooks, which draw nothing themselves.",
  "./flags/*": "Generated, one per Country. `flag` has examples.",
  "./react-router": "Joins shared parts to React Router, and draws none.",
  "./react-router.testing": "Helpers for tests.",
  "./testing": "Helpers for tests.",
  "./eslint": "Lint rules.",
};

/**
 * shadcn's own parts, used as they come, so with no doc comment. One we use
 * our own way has a comment instead.
 */
export const plainShadcn: ReadonlySet<string> = new Set([
  "components/card",
  "components/checkbox",
  "components/command",
  "components/dropdown-menu",
  "components/input",
  "components/input-group",
  "components/label",
  "components/popover",
  "components/separator",
  "components/sidebar",
  "components/switch",
  "components/textarea",
  "hooks/use-mobile",
]);

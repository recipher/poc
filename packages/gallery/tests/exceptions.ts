/**
 * What `@poc/ui` exports with nothing to draw, each with its reason: an entry
 * of its `package.json`'s `exports`, or one file as `components/<name>`.
 */
export const exceptions: Record<string, string> = {
  "./lib/*": "Functions, types and data.",
  "./hooks/*": "Hooks, which draw nothing themselves.",
  "./flags/*": "Generated, one per Country. `flag` has examples.",
  "./react-router": "Joins shared parts to React Router, and draws none.",
  "./testing": "Helpers for tests.",
  "./eslint": "Lint rules.",
};

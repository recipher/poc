import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import { poc } from "@poc/ui/eslint";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

const restricted = {
  // Heroicons at 16/solid (size-4) or 20/solid (size-5); shadcn brings lucide.
  icons: [
    {
      group: ["lucide-react", "lucide-react/*"],
      message:
        "Icons are Heroicons: @heroicons/react/16/solid (size-4) or 20/solid (size-5).",
    },
    {
      group: [
        "@heroicons/react/24/*",
        "@heroicons/react/outline",
        "@heroicons/react/solid",
      ],
      message: "Use @heroicons/react/16/solid (size-4) or 20/solid (size-5).",
    },
  ],
  data: [
    {
      group: ["kysely", "@poc/db", "@poc/db/*", "**/lib/db.server"],
      message:
        "Read data through the App's app/data factory, from the router context (packages/db/README.md).",
    },
  ],
  core: [
    {
      group: ["react-router", "react-router/*", "next", "next/*"],
      message:
        "The core is framework-neutral (ADR 0009): put this in an adapter.",
    },
  ],
};

/** Flat config replaces a rule per block, so each block lists every set. */
function restrictImports(...sets) {
  return {
    "no-restricted-imports": ["error", { patterns: sets.flat() }],
  };
}

/** Dates in an email, which no component draws. */
const emails = [
  "packages/inbox/subscriber/**",
  "packages/settings/app/data/email-change.server.ts",
];

/** Dates the Assistant's model reads, and the live checks that compare with them. */
const prompt = [
  "packages/assistant/src/server/prompt.ts",
  "packages/assistant/src/checks/cases.ts",
];

/**
 * Where each design system rule is off: a package that still has uses, and
 * `ui`, which builds what most of them point to. Take a package out with its
 * last use.
 */
const designSystemOff = {
  "no-palette": [],
  "no-type-size": [],
  "no-wrapped-import": ["packages/ui/**"],
  "no-raw-table": ["packages/ui/**"],
  "no-raw-checkbox": ["packages/ui/**"],
  "no-raw-date-input": ["packages/ui/**"],
  "no-raw-radio": ["packages/ui/**"],
  "no-date-format": ["packages/ui/**", ...emails, ...prompt],
  "name-icon-button": ["packages/ui/**"],
  "no-list-column": ["packages/ui/**"],
  "no-match-text": ["packages/{gallery,ui}/**"],
};

export default defineConfig([
  globalIgnores([
    "**/node_modules",
    "**/build",
    "**/.react-router",
    "**/.next",
    "**/.next-*",
    "**/.open-next",
    "**/next-env.d.ts",
    "**/.sst",
    "**/coverage",
    "**/playwright-report",
    "**/sst-env.d.ts",
    ".agents",
    ".claude",
    // External Apps run their own checks.
    "external",
  ]),
  // An exception that's no longer needed fails.
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  {
    files: ["**/*.{js,ts,tsx}"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      // Pinned so two configs sharing one typescript-eslint, as when the root
      // hook lints `external/` before its install, don't guess the root.
      parserOptions: { tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    files: ["**/*.{js,ts,tsx}"],
    plugins: { poc },
    rules: {
      "poc/cite-the-adr": "error",
      "poc/describe-whats-there": "error",
    },
  },
  {
    files: ["**/*.tsx"],
    plugins: { poc },
    rules: { "poc/typographic-quotes": "error" },
  },
  {
    // Every App draws with @poc/ui, whatever its framework.
    files: ["packages/ui/src/**/*.{ts,tsx}"],
    ignores: ["packages/ui/src/react-router/**"],
    plugins: { poc },
    rules: { "poc/no-framework": "error" },
  },
  {
    files: ["packages/**/*.{js,ts,tsx}"],
    plugins: { poc },
    rules: { "poc/exception-reason": "error" },
  },
  ...Object.entries(designSystemOff).map(([rule, off]) => ({
    files: ["packages/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", ...off],
    plugins: { poc },
    rules: { [`poc/${rule}`]: "error" },
  })),
  {
    // SST loads its global types through this reference.
    files: ["sst.config.ts"],
    rules: { "@typescript-eslint/triple-slash-reference": "off" },
  },
  {
    files: ["**/*.tsx"],
    extends: [reactHooks.configs.flat.recommended],
  },
  {
    // Apps only: shadcn components in packages/ui export variant helpers
    // alongside the component by design.
    files: ["packages/*/app/**/*.tsx"],
    extends: [reactRefresh.configs.vite()],
    rules: {
      // React Router route modules export these alongside the component.
      "react-refresh/only-export-components": [
        "error",
        {
          allowExportNames: [
            "meta",
            "links",
            "headers",
            "loader",
            "clientLoader",
            "action",
            "clientAction",
            "ErrorBoundary",
            "HydrateFallback",
            "Layout",
            "handle",
            "shouldRevalidate",
            "middleware",
            "clientMiddleware",
          ],
        },
      ],
    },
  },
  {
    // Generated by `db:types`, never edited: a database with no tables
    // generates an empty `DB`.
    files: ["packages/*/db/types.ts"],
    rules: { "@typescript-eslint/no-empty-object-type": "off" },
  },
  {
    files: ["packages/**/*.{ts,tsx}"],
    rules: restrictImports(restricted.icons),
  },
  {
    // Only the App's data layer, its database wiring and the root middleware
    // that puts the factory on the context reach the database.
    files: ["packages/*/app/**/*.{ts,tsx}"],
    ignores: [
      "packages/*/app/data/**",
      "packages/*/app/lib/**",
      "packages/*/app/test/**",
      "packages/*/app/root.tsx",
      "**/*.test.{ts,tsx}",
    ],
    rules: restrictImports(restricted.icons, restricted.data),
  },
  {
    // The Shell–App contract's framework-neutral core (ADR 0009): only the
    // adapters beside it may know a router.
    files: ["packages/*/src/core/**"],
    rules: restrictImports(restricted.icons, restricted.core),
  },
  prettier,
]);

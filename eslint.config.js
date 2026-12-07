import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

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
    "**/sst-env.d.ts",
    ".agents",
    ".claude",
    // External Apps run their own checks.
    "external",
  ]),
  {
    files: ["**/*.{js,ts,tsx}"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
  },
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
    // The Shell–App contract's framework-neutral core (ADR 0009): only the
    // adapters beside it may know a router.
    files: ["packages/*/src/core/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["react-router", "react-router/*", "next", "next/*"],
              message:
                "The core is framework-neutral (ADR 0009): put this in an adapter.",
            },
          ],
        },
      ],
    },
  },
  prettier,
]);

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
    "**/.sst",
    "**/sst-env.d.ts",
    ".agents",
    ".claude",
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
  prettier,
]);

import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

// The platform's rules, as they apply to an App.
export default defineConfig([
  globalIgnores([
    "node_modules",
    "build",
    "vendor",
    ".react-router",
    ".sst",
    "coverage",
    "test-results",
    "playwright-report",
    "e2e/.certificate",
    "sst-env.d.ts",
  ]),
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
    // SST loads its global types through this reference.
    files: ["sst.config.ts"],
    rules: { "@typescript-eslint/triple-slash-reference": "off" },
  },
  {
    files: ["**/*.tsx"],
    extends: [reactHooks.configs.flat.recommended],
  },
  {
    files: ["app/**/*.tsx"],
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

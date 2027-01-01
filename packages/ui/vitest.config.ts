import { defineConfig } from "vitest/config";
import { coverage } from "../../vitest.coverage.ts";
import { testTimeout } from "../../vitest.timeouts.ts";

export default defineConfig({
  test: {
    // shadcn's components, as `npx shadcn add` wrote them, are left out:
    // they're shadcn's code, not ours. Those we've added behaviour to and
    // test (button, sonner, spinner, tooltip) still count.
    coverage: coverage(["src/**/*.{js,ts,tsx}"], {
      exclude: [
        ...[
          "alert",
          "badge",
          "calendar",
          "card",
          "checkbox",
          "command",
          "dialog",
          "dropdown-menu",
          "input-group",
          "input",
          "label",
          "popover",
          "select",
          "separator",
          "sheet",
          "sidebar",
          "skeleton",
          "switch",
          "table",
          "textarea",
        ].map((name) => `src/components/${name}.tsx`),
        "src/hooks/use-mobile.ts",
      ],
    }),
    testTimeout,
    unstubGlobals: true,
    environment: "jsdom",
    setupFiles: ["../../vitest.console.ts", "./vitest.setup.ts"],
  },
});

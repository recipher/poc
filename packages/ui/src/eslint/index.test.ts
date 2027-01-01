// @vitest-environment node
import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { describe, it } from "vitest";
import { poc } from "./index.js";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const ticket =
  "Cite the ADR, not the ticket. Where the ticket holds discussion recorded nowhere else, disable it with `eslint-disable-next-line` above the comment, giving that reason.";

tester.run("cite-the-adr", poc.rules["cite-the-adr"], {
  valid: [
    "// Framing is the Shell's (ADR 0009).",
    "// The tuple app:account#account_member.",
    "// The ruleset at packages/fga#model, and &#39;.",
    "// Contract level 5, and Postgres v18.",
    'const issue = "#821"; // a string, not a comment',
    "// eslint-disable-next-line no-console -- see #821\nconsole.log(1);",
  ],
  invalid: [
    ...[
      "// See #821.",
      "// Settled (#793, #807).",
      "/* #812's answer. */",
      "/**\n * The answer\n * in #812.\n */",
    ].map((code) => ({
      code,
      errors: [{ message: ticket, line: 1, column: 1 }],
    })),
    ...[
      "Shell",
      "Home",
      "Worker",
      "Time",
      "Account",
      "Files",
      "Holidays",
      "Legal Entities",
      "Entities",
      "Track",
      "Access",
      "Service",
      "Inbox",
      "Settings",
      "Assistant",
      "Notifications",
    ].map((app) => ({
      code: `// Added in ${app} v5.`,
      errors: [{ message: ticket }],
    })),
    {
      name: "reports a run of line comments once, where it starts",
      code: "const a = 1;\n// Settled in Time\n// v5, and #821.\nconst b = 2;",
      errors: [{ message: ticket, line: 2, column: 1 }],
    },
    {
      name: "reads comments apart when code parts them",
      code: "// See #1.\nconst a = 1;\n// See #2.",
      errors: [
        { message: ticket, line: 1 },
        { message: ticket, line: 3 },
      ],
    },
  ],
});

const there =
  "Docs describe what's there: another ticket's work makes this stale.";

tester.run("describe-whats-there", poc.rules["describe-whats-there"], {
  valid: [
    "// A Policy not yet approved, which the approver will see.",
    "// An Invitation with no User yet.",
    "// The server will refuse it.",
    "// Nothing is saved yet. The next save will clear it.",
    "// Kept for later, then for the next stage.",
    'const copy = "Nothing for now";',
  ],
  invalid: [
    "// One Region for now.",
    "// No Type counts in hours yet: it shows days, as it will.",
    "// Shown, as it will once one does.",
    "// No Type counts in hours\n// yet, but one will.",
    "// Left to a later ticket.",
    "// A future spec adds it.",
    "// In the next release.",
    "// Upcoming PRs fill it in.",
    "/* The next slice. */",
  ].map((code) => ({ code, errors: [{ message: there, line: 1 }] })),
});

const quotes = "Copy uses typographic quotes: ’ and “ ”, not ' and \".";

tester.run("typographic-quotes", poc.rules["typographic-quotes"], {
  valid: [
    "const a = <p>Worker’s “notes”</p>;",
    'const a = <p className="it\'s">Fine</p>;',
    'const a = <p>{"Worker\'s"}</p>;',
  ],
  invalid: [
    {
      code: "const a = <p>Worker's</p>;",
      errors: [{ message: quotes, line: 1, column: 14 }],
    },
    {
      code: 'const a = <p>The "notes" <b>here</b></p>;',
      errors: [{ message: quotes }],
    },
    { code: "const a = <p>Worker&apos;s</p>;", errors: [{ message: quotes }] },
  ],
});

const framework =
  "@poc/ui works in every App, React Router or Next.js: take a link, a value or a callback as a prop. What needs React Router goes in @poc/ui/react-router.";

tester.run("no-framework", poc.rules["no-framework"], {
  valid: [
    'import { useState } from "react";',
    'import { useTheme } from "next-themes";',
    'import { next } from "./next";',
    'export * from "../lib/react-router-like";',
    "const later = (path) => import(path);",
  ],
  invalid: [
    'import { Link } from "react-router";',
    'import type { To } from "react-router";',
    'import { RouterProvider } from "react-router/dom";',
    'import { Link } from "react-router-dom";',
    'import { redirect } from "@react-router/node";',
    'import next from "next";',
    'import Link from "next/link";',
    'import font from "@next/font";',
    'export { Link } from "react-router";',
    'export * from "next/navigation";',
    'const router = import("react-router");',
    'type Router = import("next/navigation").Router;',
  ].map((code) => ({ code, errors: [{ message: framework }] })),
});

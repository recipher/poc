// @vitest-environment node
import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { describe, it } from "vitest";
import { poc } from "./index.js";

RuleTester.describe = describe;
RuleTester.it = it;

const languageOptions = {
  parser: tseslint.parser,
  parserOptions: { ecmaFeatures: { jsx: true } },
};
const tester = new RuleTester({ languageOptions });

const palette = (name: string) =>
  `\`${name}\` is a raw palette colour. Use a Tone (\`text-critical-text\`, \`bg-warning-fill\`) for what a state says, a Category colour (\`bg-category-1\`) to tell kinds apart, or a theme colour (\`text-muted-foreground\`, \`bg-muted\`).`;

tester.run("no-palette", poc.rules["no-palette"], {
  valid: [
    'const a = <p className="bg-critical-fill text-neutral-text" />;',
    'const a = <p className="bg-category-1 text-muted-foreground" />;',
    'const a = <p className="text-chart-5 mt-50 z-50" />;',
    { name: "an overlay", code: 'const a = "fixed inset-0 bg-black/10";' },
    'const a = "whitespace-nowrap";',
    "// Was bg-amber-50.",
    "const a = `bg-${tone}-500`;",
  ],
  invalid: [
    {
      code: 'const a = <p className="p-2 bg-amber-50" />;',
      errors: [{ message: palette("bg-amber-50"), line: 1, column: 29 }],
    },
    ...[
      "dark:hover:text-red-400",
      "border-l-slate-950",
      "bg-green-500/10",
      "ring-offset-zinc-200",
      "bg-taupe-500",
      "text-white",
      "dark:bg-black",
      "text-black/50",
    ].map((name) => ({
      code: `const tone = { a: "${name}" };`,
      errors: [{ message: palette(name) }],
    })),
    {
      name: "the palette's own variables",
      code: 'const a = "linear-gradient(var(--color-amber-500), white)";',
      errors: [{ message: palette("--color-amber-500") }],
    },
    {
      name: "a class in an arbitrary variant",
      code: 'const a = "[&>svg]:text-blue-600";',
      errors: [{ message: palette("[&>svg]:text-blue-600") }],
    },
    {
      name: "each class, where it stands",
      code: "const a = `flex ${b}\n  bg-red-50 text-red-900 bg-red-50`;",
      errors: [
        { message: palette("bg-red-50"), line: 2, column: 3 },
        { message: palette("text-red-900"), line: 2, column: 13 },
      ],
    },
  ],
});

const size = (name: string) =>
  `\`${name}\` isn't one of the named type sizes. Use \`text-2xs\` for labels inside calendars, charts and count bubbles, \`text-xs\` for badges and hints, \`text-sm\` for most text, \`text-base\`, \`text-lg\` or \`text-xl\` for titles, or \`text-2xl\` for a key figure.`;

tester.run("no-type-size", poc.rules["no-type-size"], {
  valid: [
    'const a = "text-2xs text-xs text-sm text-base text-lg text-xl text-2xl";',
    'const a = "text-sm/6 md:text-2xl";',
    {
      name: "a colour",
      code: 'const a = "text-[Highlight] text-[#fff] text-(--ink)";',
    },
    {
      name: "other one-off values",
      code: 'const a = "w-[380px] max-h-[90vh] rounded-[5px] leading-[1.1]";',
    },
  ],
  invalid: [
    "text-[11px]",
    "text-[0.85em]",
    "text-[.8rem]",
    "md:text-[13px]/4",
    "text-[clamp(1rem,2vw,2rem)]",
    "text-[length:var(--size)]",
    "text-(length:--size)",
    "[font-size:11px]",
    "text-3xl",
    "sm:text-4xl/tight",
    "text-9xl",
  ].map((name) => ({
    code: `const a = cn("flex ${name}", b);`,
    errors: [{ message: size(name), line: 1, column: 20 }],
  })),
});

const wrapped = {
  sonner:
    "Show a toast with `toastSuccess`, `toastError` or `toastNotice` from `@poc/ui/components/sonner`, not `sonner`.",
  "radix-ui":
    "Use the component that wraps it in `@poc/ui/components`, not `radix-ui`.",
  cmdk: "Use `Combobox` from `@poc/ui/components/combobox`, or the parts in `@poc/ui/components/command`, not `cmdk`.",
  "react-day-picker":
    "Use `DatePicker` from `@poc/ui/components/date-picker`, or `Calendar` from `@poc/ui/components/calendar`, not `react-day-picker`.",
};

tester.run("no-wrapped-import", poc.rules["no-wrapped-import"], {
  valid: [
    'import { toastError } from "@poc/ui/components/sonner";',
    'import { toast } from "./sonner";',
    'import { Command } from "cmdk-like";',
    'const name = "sonner";',
  ],
  invalid: [
    ...Object.entries(wrapped).map(([name, message]) => ({
      code: `import { a } from "${name}";`,
      errors: [{ message }],
    })),
    {
      code: 'import * as Dialog from "@radix-ui/react-dialog";',
      errors: [{ message: wrapped["radix-ui"] }],
    },
    ...[
      'import "react-day-picker/style.css";',
      'import type { DateRange } from "react-day-picker";',
      'export { DayPicker } from "react-day-picker";',
      'export * from "react-day-picker/locale";',
      'const picker = import("react-day-picker");',
      'type Range = import("react-day-picker").DateRange;',
    ].map((code) => ({
      code,
      errors: [{ message: wrapped["react-day-picker"] }],
    })),
  ],
});

/** What every rule on raw elements leaves alone. */
const allowedElements = [
  "const a = <button>Save</button>;",
  "const a = <label>Name <input /></label>;",
  "const a = <fieldset />;",
  'const a = <input type="hidden" />;',
  "const a = <input type={type} />;",
  "const a = <input {...props} />;",
];

tester.run("no-raw-table", poc.rules["no-raw-table"], {
  valid: [...allowedElements, "const a = <Table />;"],
  invalid: [
    {
      code: "const a = <table><tbody /></table>;",
      errors: [
        {
          message:
            "Use `Table` from `@poc/ui/components/table`, not `<table>`.",
          line: 1,
          column: 11,
        },
      ],
    },
  ],
});

for (const { rule, type, message } of [
  {
    rule: "no-raw-checkbox",
    type: "checkbox",
    message:
      'Use `Checkbox` from `@poc/ui/components/checkbox`, not an input of type "checkbox".',
  },
  {
    rule: "no-raw-date-input",
    type: "date",
    message:
      'Use `DatePicker` from `@poc/ui/components/date-picker`, not an input of type "date".',
  },
  {
    rule: "no-raw-radio",
    type: "radio",
    message:
      'Use `RadioGroup` from `@poc/ui/components/radio-group`, not an input of type "radio".',
  },
] as const) {
  tester.run(rule, poc.rules[rule], {
    valid: [
      ...allowedElements,
      "const a = <table />;",
      `const a = <Choice type="${type}" />;`,
    ],
    invalid: [
      `const a = <input type="${type}" />;`,
      `const a = <input type={"${type}"} />;`,
      `const a = <input type={\`${type}\`} />;`,
      `const a = <input type={one ? "${type}" : "text"} />;`,
      `const a = <Input type="${type}" />;`,
    ].map((code) => ({ code, errors: [{ message }] })),
  });
}

const date =
  "Draw a moment with `Moment` from `@poc/ui/components/moment`, and write a date with `formatDate` from `@poc/ui/lib/date`, so every App's read the same.";

tester.run("no-date-format", poc.rules["no-date-format"], {
  valid: [
    "const a = (1234).toLocaleString();",
    "const a = at.toLocaleString();",
    'const a = new Intl.NumberFormat("en-GB");',
    "const a = (options: Intl.DateTimeFormatOptions) => options;",
    "const a = formatDate(day);",
  ],
  invalid: [
    'const a = new Intl.DateTimeFormat("en-GB");',
    "const a = Intl.DateTimeFormat().format(at);",
    "const { DateTimeFormat } = Intl;",
    "const a = at.toLocaleDateString();",
    "const a = at?.toLocaleTimeString([]);",
    'const a = at["toLocaleDateString"]();',
  ].map((code) => ({ code, errors: [{ message: date, line: 1 }] })),
});

const nameless =
  "A button that shows only an icon needs a name: give it an `aria-label` saying what it does and to what, such as “Remove Ana Silva”.";
const icon =
  'import { XMarkIcon, Bars3Icon as Menu } from "@heroicons/react/16/solid";';

tester.run("name-icon-button", poc.rules["name-icon-button"], {
  valid: [
    '<Button aria-label="Close"><XMarkIcon /></Button>',
    "<Button aria-label={label}><XMarkIcon /></Button>",
    '<Button aria-labelledby="title"><XMarkIcon /></Button>',
    '<button title="Close"><XMarkIcon /></button>',
    "<Button><XMarkIcon /> Close</Button>",
    '<Button><XMarkIcon /><span className="sr-only">Close</span></Button>',
    '<button><XMarkIcon aria-label="Close" /></button>',
    "<button><svg><title>Close</title></svg></button>",
    '<button><img src={src} alt="Close" /></button>',
    "<Button><XMarkIcon />{label}</Button>",
    "<Button><XMarkIcon />{open && <span>Close</span>}</Button>",
    {
      name: "props it can't see",
      code: "<Button {...props}><XMarkIcon /></Button>",
    },
    {
      name: "a component that may draw a name",
      code: "<Button><XMarkIcon /><Label /></Button>",
    },
    "<Button>{children}</Button>",
    "<button />",
    "<span><XMarkIcon /></span>",
    '<Button asChild><Link to="/" aria-label="Home"><XMarkIcon /></Link></Button>',
    '<Button asChild aria-label="Home"><Link to="/"><XMarkIcon /></Link></Button>',
    '<TooltipTrigger asChild aria-label="Close"><Button><XMarkIcon /></Button></TooltipTrigger>',
    "<DialogTrigger asChild><Button>Add</Button></DialogTrigger>",
  ].map((test) =>
    typeof test === "string"
      ? `${icon}\nconst a = ${test};`
      : { ...test, code: `${icon}\nconst a = ${test.code};` },
  ),
  invalid: [
    '<Button size="icon"><XMarkIcon /></Button>',
    "<button>\n  <XMarkIcon aria-hidden />\n</button>",
    { name: "an icon by its import", code: "<button><Menu /></button>" },
    "<button><svg><path /></svg></button>",
    '<button><img src={src} alt="" /></button>',
    '<Button aria-label=""><XMarkIcon /></Button>',
    "<Button aria-label={undefined}><XMarkIcon /></Button>",
    "<Button>{open ? <XMarkIcon /> : <Menu />}</Button>",
    "<Button>{open && <XMarkIcon />}</Button>",
    '<Button><span className="p-1"><XMarkIcon /></span>{" "}</Button>',
    "<Button><><XMarkIcon /></></Button>",
    "<Button><XMarkIcon /><span aria-hidden>Close</span></Button>",
    "<DropdownMenuTrigger><XMarkIcon /></DropdownMenuTrigger>",
    "<InputGroupButton><XMarkIcon /></InputGroupButton>",
    '<Button asChild><Link to="/"><XMarkIcon /></Link></Button>',
    {
      name: "a trigger and its button once",
      code: "<TooltipTrigger asChild><Button><XMarkIcon /></Button></TooltipTrigger>",
    },
  ].map((test) => {
    const { code, ...rest } = typeof test === "string" ? { code: test } : test;
    return {
      ...rest,
      code: `${icon}\nconst a = ${code};`,
      errors: [{ message: nameless, line: 2 }],
    };
  }),
});

const reason =
  "Say why this exception to the design system is needed, after `--`: `eslint-disable-next-line poc/no-palette -- A brand colour: no Tone fits.`";
const inline =
  "Except one place from a design system rule with `eslint-disable-next-line`, which is reported once it's no longer needed, not with an `eslint` comment.";

// The comments name the plugin's rules, which ESLint then looks up.
new RuleTester({ languageOptions, plugins: { poc } }).run(
  "exception-reason",
  poc.rules["exception-reason"],
  {
    valid: [
      "// eslint-disable-next-line poc/no-palette -- A brand colour.\nconst a = 1;",
      "/* eslint-disable poc/no-raw-table, no-console -- Markdown. */",
      "const a = 1; // eslint-disable-line poc/no-palette -- A brand colour.",
      "/* eslint-disable -- Generated. */",
      {
        name: "other rules' exceptions",
        code: "/* eslint-disable no-console */\n// eslint-disable-next-line poc/cite-the-adr\nconst a = 1;",
      },
      "/* eslint-enable poc/no-palette */",
      "/* eslint no-console: off */",
      "// The palette: eslint-disable-next-line poc/no-palette",
    ],
    invalid: [
      ...[
        "// eslint-disable-next-line poc/no-palette",
        "// eslint-disable-next-line no-console, poc/no-type-size",
        "/* eslint-disable-next-line poc/no-raw-table -- */",
        "/* eslint-disable poc/no-date-format */",
        "/* eslint-disable poc/exception-reason */",
        "const a = 1; // eslint-disable-line poc/name-icon-button",
        "const a = <p>{/* eslint-disable-next-line poc/no-palette */}</p>;",
      ].map((code) => ({ code, errors: [{ message: reason, line: 1 }] })),
      ...[
        "/* eslint-disable */",
        "// eslint-disable-next-line",
        "const a = 1; // eslint-disable-line",
      ].map((code) => ({
        name: `every rule: ${code}`,
        code,
        errors: [{ message: reason, line: 1 }],
      })),
      {
        code: "/* eslint poc/no-palette: off -- A brand page. */",
        errors: [{ message: inline }],
      },
    ],
  },
);

const listColumn = (name: string) =>
  `\`${name}\` lays out a list's column by hand. Use \`ListAndDetail\` from \`@poc/ui/patterns/list-and-detail\`, or \`ProfileSplit\` from \`@poc/ui/components/profile-split\` for a record with no list.`;

tester.run("no-list-column", poc.rules["no-list-column"], {
  valid: [
    "const a = <ListAndDetail noun={worker} />;",
    'const a = "w-80 w-list-columns";',
    "// Was md:w-list-column.",
  ],
  invalid: ["w-list-column", "md:w-list-column", "max-md:!w-list-column"].map(
    (name) => ({
      code: `const a = cn("flex ${name}", b);`,
      errors: [{ message: listColumn(name), line: 1, column: 20 }],
    }),
  ),
});

const noMatchText =
  "The empty state Pattern holds this wording. Use `NoMatch` from `@poc/ui/patterns/empty-state`, which names the search and filters and offers to clear them.";

tester.run("no-match-text", poc.rules["no-match-text"], {
  valid: [
    'const a = <NoMatch noun={worker} query="smith" onClear={clear} />;',
    "const a = <p>No Workers yet</p>;",
    "const a = <p>Now the days match the Schedule.</p>;",
    "const a = <p>No Notes. Add a match.</p>;",
    {
      name: "two elements",
      code: "const a = <ul><li>No</li><li>match</li></ul>;",
    },
    { name: "a class", code: 'const a = <p className="no-match">{a}</p>;' },
    { name: "a log", code: 'console.warn("No routes match");' },
    "// Nothing matches.",
  ],
  invalid: [
    "<p>No Pay runs match.</p>",
    '<p>\n  No {workers} match{" "}\n  <strong>{query}</strong>.\n</p>',
    "<>No <b>Workers</b> match</>",
    "<p>{query ? `No ${things} match` : null}</p>",
    '<p>{found || "No templates match."}</p>',
    "<p>Nothing matches.</p>",
    "<p>Nothing here matches “{query}”</p>",
    '<List empty="No Workers match" />',
    "<List empty={query ? <>No requests match {query}</> : undefined} />",
    "<p>No Worker matches</p>",
  ].map((code) => ({
    code: `const a = ${code};`,
    errors: [{ message: noMatchText }],
  })),
});

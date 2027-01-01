// Rules on Tailwind classes. They read every string, as most status colours
// sit in constants and not in a `className`, and nothing but a class looks
// like one of these.

/**
 * A rule reporting each class `find` names in a string, once a string, where
 * it stands. `find` takes the text between two spaces, and gives the part to
 * name in the message.
 * @returns {import("eslint").Rule.RuleModule}
 */
function classRule(description, message, find) {
  return {
    meta: {
      type: "problem",
      docs: { description },
      messages: { refused: message },
      schema: [],
    },
    create(context) {
      const { sourceCode } = context;
      function check(node) {
        const seen = new Set();
        for (const word of sourceCode.getText(node).matchAll(/[^\s"'`]+/g)) {
          const name = find(word[0]);
          if (!name || seen.has(name)) continue;
          seen.add(name);
          const start = node.range[0] + word.index + word[0].indexOf(name);
          context.report({
            loc: {
              start: sourceCode.getLocFromIndex(start),
              end: sourceCode.getLocFromIndex(start + name.length),
            },
            messageId: "refused",
            data: { name },
          });
        }
      }
      return {
        Literal(node) {
          if (typeof node.value === "string") check(node);
        },
        TemplateElement: check,
      };
    },
  };
}

const hue =
  "(?:slate|gray|zinc|neutral|stone|mauve|olive|mist|taupe|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|[1-9]00|950)(?![\\w-])";
const opacity = "(?:/[^\\s)]+)?";
const variable = new RegExp(`--color-${hue}`);
const shade = new RegExp(`^.*[a-z]-${hue}${opacity}`);
const blackOrWhite = new RegExp(
  `^(?:.*:)?!?(?:bg|text|border(?:-[xytrblse])?|ring|ring-offset|outline|divide|fill|stroke|from|via|to|shadow|decoration|accent|caret|placeholder)-(?:white|black)(?![\\w-])${opacity}`,
);
/** Darkens the page behind a dialog, in either theme. */
const overlay = /(?:^|:)!?bg-black\//;

export const noPalette = classRule(
  "Colours are the design system's, not Tailwind's palette.",
  "`{{name}}` is a raw palette colour. Use a Tone (`text-critical-text`, `bg-warning-fill`) for what a state says, a Category colour (`bg-category-1`) to tell kinds apart, or a theme colour (`text-muted-foreground`, `bg-muted`).",
  (word) => {
    const [name] =
      variable.exec(word) ?? shade.exec(word) ?? blackOrWhite.exec(word) ?? [];
    return name && !overlay.test(name) ? name : undefined;
  },
);

// `text-[…]` holds a colour as well: a size starts with a digit or a sum, or
// says it's a length.
const typeSize =
  /^(?:.*:)?!?(?:text-\[(?:length:|percentage:|calc\(|clamp\(|min\(|max\(|[\d.])[^\]]*\]|text-\((?:length|percentage):[^)]*\)|text-[3-9]xl(?![\w-])|\[font-size:[^\]]*\])(?:\/\S+)?/;

/** As wide as a list's column, whatever it's from: `md:w-list-column`. */
const listColumn = /^(?:.*:)?!?w-list-column(?![\w-])/;

export const noListColumn = classRule(
  "The list-and-detail Pattern lays out a list beside its record.",
  "`{{name}}` lays out a list's column by hand. Use `ListAndDetail` from `@poc/ui/patterns/list-and-detail`, or `ProfileSplit` from `@poc/ui/components/profile-split` for a record with no list.",
  (word) => listColumn.exec(word)?.[0],
);

export const noTypeSize = classRule(
  "Text takes one of the named sizes.",
  "`{{name}}` isn't one of the named type sizes. Use `text-2xs` for labels inside calendars, charts and count bubbles, `text-xs` for badges and hints, `text-sm` for most text, `text-base`, `text-lg` or `text-xl` for titles, or `text-2xl` for a key figure.",
  (word) => typeSize.exec(word)?.[0],
);

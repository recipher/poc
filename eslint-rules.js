/* eslint-disable poc/cite-the-adr, poc/describe-whats-there -- its comments quote what they report. */
// The platform's own lint rules, for standards a pattern can check. Each
// External App keeps a copy beside its eslint.config.js.

/** The Apps, as a spec names a release of one: `Time v5`. */
const apps =
  "Shell|Time|Track|Files|Holidays|Entities|Worker|Access|Account|Assistant|Home|Inbox|Notifications|Service|Settings";

/**
 * The file's comments, but directives, as one text each: a run of `//` lines
 * is one, so a sentence across lines is read whole.
 */
function comments(sourceCode) {
  const runs = [];
  for (const comment of sourceCode.getAllComments()) {
    if (/^\s*(eslint|global|globals)[\s-]/.test(comment.value)) continue;
    const last = runs.at(-1);
    if (
      comment.type === "Line" &&
      last?.type === "Line" &&
      last.loc.end.line === comment.loc.start.line - 1 &&
      last.loc.start.column === comment.loc.start.column
    ) {
      last.text += ` ${comment.value}`;
      last.loc = { start: last.loc.start, end: comment.loc.end };
    } else {
      runs.push({ type: comment.type, text: comment.value, loc: comment.loc });
    }
  }
  return runs.map(({ text, loc }) => ({
    text: text.replace(/\s*\n\s*\*?\s*/g, " "),
    loc,
  }));
}

/**
 * A rule reporting each comment one of `patterns` matches, at its first line:
 * `eslint-disable-next-line` goes above the comment.
 */
function commentRule(description, patterns) {
  return {
    meta: { type: "suggestion", docs: { description }, schema: [] },
    create(context) {
      return {
        Program() {
          for (const { text, loc } of comments(context.sourceCode)) {
            const hit = patterns.find(({ pattern }) => pattern.test(text));
            if (hit) context.report({ loc: loc.start, message: hit.message });
          }
        },
      };
    },
  };
}

const ticket =
  "Cite the ADR, not the ticket. Where the ticket holds discussion recorded nowhere else, disable it with `eslint-disable-next-line` above the comment, giving that reason.";
const there =
  "Docs describe what's there: another ticket's work makes this stale.";

export const poc = {
  rules: {
    "cite-the-adr": commentRule("Comments cite the ADR, not the ticket.", [
      // `#821`, `(#793, #807)`, `#812's`; not `app:account#account_member`.
      { pattern: /(?<![\w&/#])#\d+\b/, message: ticket },
      { pattern: new RegExp(`\\b(?:${apps}) v\\d+\\b`), message: ticket },
    ]),
    "describe-whats-there": commentRule(
      "Comments describe what's there, not another ticket's work.",
      [
        { pattern: /\bfor now\b/i, message: there },
        // `No Type counts in hours yet …: … as it will once one does`, but
        // not a state: `not yet approved`, `with no User yet`.
        { pattern: /(?<!\bnot )\byet\b[^.]*\bwill\b/i, message: there },
        { pattern: /\bwill once\b/i, message: there },
        {
          pattern:
            /\b(?:later|future|next|upcoming) (?:ticket|spec|release|slice|PR)s?\b/i,
          message: there,
        },
      ],
    ),
  },
};

/** User-facing copy with straight quotes, for `no-restricted-syntax`. */
export const straightQuotes = [
  {
    selector: "JSXText[value=/['\"]/]",
    message: "Copy uses typographic quotes: ’ and “ ”, not ' and \".",
  },
];

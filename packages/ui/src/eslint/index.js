// The platform's own lint rules, as one ESLint plugin. In JavaScript, because
// an External App's config loads them from a vendored package, and Node
// doesn't strip types under node_modules. Each is off until a config names it,
// so re-vendoring never brings an External App a failing check.
import { citeTheAdr, describeWhatsThere } from "./comments.js";
import { noFramework } from "./framework.js";
import { typographicQuotes } from "./quotes.js";

export const poc = {
  rules: {
    "cite-the-adr": citeTheAdr,
    "describe-whats-there": describeWhatsThere,
    "typographic-quotes": typographicQuotes,
    "no-framework": noFramework,
  },
};

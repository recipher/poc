// The platform's own lint rules, as one ESLint plugin. In JavaScript, because
// an External App's config loads them from a vendored package, and Node
// doesn't strip types under node_modules. Each is off until a config names it,
// so re-vendoring never brings an External App a failing check.
import { noListColumn, noPalette, noTypeSize } from "./classes.js";
import { citeTheAdr, describeWhatsThere } from "./comments.js";
import { noDateFormat } from "./dates.js";
import {
  noRawCheckbox,
  noRawDateInput,
  noRawRadio,
  noRawTable,
} from "./elements.js";
import { exceptionReason } from "./exceptions.js";
import { noFramework } from "./framework.js";
import { nameIconButton } from "./icon-button.js";
import { noWrappedImport } from "./imports.js";
import { typographicQuotes } from "./quotes.js";
import { noMatchText } from "./wording.js";

/** An exception to one of these gives its reason. */
const designSystem = {
  "no-palette": noPalette,
  "no-type-size": noTypeSize,
  "no-list-column": noListColumn,
  "no-wrapped-import": noWrappedImport,
  "no-raw-table": noRawTable,
  "no-raw-checkbox": noRawCheckbox,
  "no-raw-date-input": noRawDateInput,
  "no-raw-radio": noRawRadio,
  "no-date-format": noDateFormat,
  "name-icon-button": nameIconButton,
  "no-match-text": noMatchText,
};

export const poc = {
  rules: {
    "cite-the-adr": citeTheAdr,
    "describe-whats-there": describeWhatsThere,
    "typographic-quotes": typographicQuotes,
    "no-framework": noFramework,
    ...designSystem,
    "exception-reason": exceptionReason(Object.keys(designSystem)),
  },
};

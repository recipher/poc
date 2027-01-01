---
# For Claude Code
paths:
  - "packages/*/app/**/*.tsx"
  - "packages/ui/src/**/*.tsx"
  - "packages/chrome/src/**/*.tsx"
  - "packages/assistant/src/**/*.tsx"
  - "external/*/app/**/*.tsx"
# For Antigravity
trigger: glob
globs: "packages/*/app/**/*.tsx, packages/ui/src/**/*.tsx, packages/chrome/src/**/*.tsx, packages/assistant/src/**/*.tsx, external/*/app/**/*.tsx"
---

# Pages and components

- Before building a list, form, dialog, filter, empty state or status, read `docs/design-system.md` at the repo's root.
- Before using a part of `@poc/ui`, read its doc comment.
- If nothing there fits, search the other Apps. If none has it, build it in yours. If one does, build yours and propose sharing it, as the guide describes.

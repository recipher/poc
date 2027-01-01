# Design

How the **Shell** and every **App** look and are put together, so that the same thing looks the same wherever a **User** meets it.

Uses **Shell** and **App** from [Platform](platform.md), **User** from [Identity](identity.md), and **Working pattern** from [Time](time.md).

## Language

**Tone**:
What a state says about itself, whoever is looking and in whichever **App**: `neutral` (nothing to notice), `progress` (under way or waiting its turn), `success` (reached the result it was meant to), `warning` (not wrong yet, but someone should look) or `critical` (wrong now, or refused).
_Avoid_: Severity, variant, status colour

**Category colour**:
One of six numbered colours that tell kinds apart and mean nothing by themselves. Each **App** chooses which kind gets which, and a name or key always sits beside it.
_Avoid_: Palette colour, tag colour

**Foundation**:
A named colour, type size or spacing with a stated use, shared by the **Shell** and every **App**.
_Avoid_: Token, design token, theme variable

**Pattern**:
A shared way of putting together part of a page that two or more **Apps** build for the same job, such as a list with its record. A **Working pattern** is not one.
_Avoid_: Template, layout, recipe

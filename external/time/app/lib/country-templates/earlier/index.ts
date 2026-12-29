/**
 * Every earlier version of a template, each a copy of its file as it was,
 * named by its code and version: `dk-1.ts`. A Policy adopted from one is
 * told what changed since (ADR 0120), so none is ever changed or removed.
 */
import type { CountryTemplate } from "../template.ts";

/** Every version of a template but its newest. */
export const earlierTemplates: readonly CountryTemplate[] = [];

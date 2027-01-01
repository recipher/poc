import type { ComponentType } from "react";

export type Theme = "light" | "dark";

/** Every example is given the theme it's drawn in, for parts that take one. */
export type Example = ComponentType<{ theme: Theme }>;

/**
 * Each file's examples, by the file's path. Loaded one file at a time, so
 * that an example that fails to load breaks only its own file's.
 */
const files = import.meta.glob<Record<string, Example>>("../examples/**/*.tsx");

function pathOf(file: string) {
  return file.slice("../examples/".length, -".tsx".length);
}

/** Every example's id: its file's path, then its export (`button/Variants`). */
export async function listExamples(): Promise<string[]> {
  const ids = await Promise.all(
    Object.entries(files).map(async ([file, load]) =>
      Object.keys(await load()).map((name) => `${pathOf(file)}/${name}`),
    ),
  );
  return ids.flat().sort();
}

export async function loadExample(id: string): Promise<Example> {
  const slash = id.lastIndexOf("/");
  const file = await files[`../examples/${id.slice(0, slash)}.tsx`]?.();
  const example = file?.[id.slice(slash + 1)];
  if (!example) throw new Error(`The gallery has no example “${id}”.`);
  return example;
}

export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
}

export function preferredTheme(): Theme {
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

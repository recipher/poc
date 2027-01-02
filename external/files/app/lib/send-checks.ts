import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";

import { maxFiles } from "./transfers";
import type { ChosenFile } from "./use-send";

export type ContentsField = "files" | "title";
export const contentsFields = ["files", "title"] as const;

/** Said as soon as they're chosen, as no one field is left to say it. */
export function tooManyFiles(files: readonly ChosenFile[]) {
  const extra = files.length - maxFiles;
  return extra > 0
    ? `A Transfer holds up to ${maxFiles} files. Remove ${extra}.`
    : undefined;
}

function filesError(files: readonly ChosenFile[]): string | undefined {
  if (files.length === 0) return "Choose at least one file";
  const unsaid = files.some(({ kind, problem }) => !kind && !problem);
  if (files.some(({ problem }) => problem)) {
    const remove = "Remove each file that can’t be sent";
    return unsaid ? `${remove}, and choose what the others are` : remove;
  }
  if (unsaid) return "Choose what each file is";
  return tooManyFiles(files);
}

export function contentsErrors(
  title: string,
  files: readonly ChosenFile[],
): FieldErrors<ContentsField> {
  const wrong = filesError(files);
  return {
    ...(wrong && { files: wrong }),
    ...(!title.trim() && { title: "Enter a title" }),
  };
}

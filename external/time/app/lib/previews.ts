import type { ShouldRevalidateFunctionArgs } from "react-router";

/** A `preview-…` changes nothing, so the page needn't be read again after one. */
export function rereadUnlessPreviewed({
  formData,
  defaultShouldRevalidate,
}: Pick<ShouldRevalidateFunctionArgs, "formData" | "defaultShouldRevalidate">) {
  const intent = formData?.get("intent");
  if (typeof intent === "string" && intent.startsWith("preview-")) return false;
  return defaultShouldRevalidate;
}

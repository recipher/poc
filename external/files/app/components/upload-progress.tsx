import type { ChosenFile } from "../lib/use-send";

export function UploadProgress({ file, sent }: ChosenFile) {
  return (
    <progress
      aria-label={`${file.name} uploaded`}
      max={1}
      value={sent}
      className="h-2 w-44 accent-primary"
    />
  );
}

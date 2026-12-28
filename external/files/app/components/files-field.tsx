import { XMarkIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Label } from "@poc/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { formatDate } from "@poc/ui/lib/date";
import { useId, useRef } from "react";

import { acceptedFiles } from "../lib/file-formats";
import { expiryDateOf, type FileKind, fileKindLabel } from "../lib/file-kinds";
import { maxFiles, sizeText } from "../lib/transfers";
import type { ChosenFile } from "../lib/use-send";
import { UploadProgress } from "./upload-progress";

/**
 * A Transfer's files: chosen or dropped, each given its File kind, or
 * removed. Says at once which can't be sent, how much of each has been
 * uploaded, and, once every one has a kind, the date they'd go.
 */
export function FilesField({
  files,
  kinds,
  onAdd,
  onRemove,
  onKind,
  sending,
}: {
  files: readonly ChosenFile[];
  /** Those a file may be given, which depend on who it's for. */
  kinds: readonly FileKind[];
  onAdd: (files: Iterable<File>) => void;
  onRemove: (id: number) => void;
  onKind: (id: number, kind: FileKind) => void;
  sending: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [first, ...rest] = files.flatMap(({ kind }) => (kind ? [kind] : []));
  const extra = files.length - maxFiles;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Files</Label>
      <input
        ref={input}
        id={id}
        type="file"
        multiple
        accept={acceptedFiles}
        className="sr-only"
        tabIndex={-1}
        disabled={sending}
        onChange={(event) => {
          // Copied, as clearing the input empties its own list.
          onAdd([...(event.target.files ?? [])]);
          // So the same file can be added again after it's removed.
          event.target.value = "";
        }}
      />
      <button
        type="button"
        aria-describedby={`${id}-passwords`}
        disabled={sending}
        onClick={() => input.current?.click()}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (!sending) onAdd([...event.dataTransfer.files]);
        }}
        className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50"
      >
        <span className="font-medium text-foreground">Choose files</span> or
        drop them here
        <span className="block">Up to {maxFiles}, each 100 MB at most</span>
      </button>
      <p id={`${id}-passwords`} className="text-sm text-muted-foreground">
        Remove any passwords first. We refuse files we can’t look inside, and
        ZIPs that hold programs, scripts or files that can have macros.
      </p>
      {files.length > 0 && (
        <ul aria-label="Files to send" className="divide-y rounded-md border">
          {files.map((each) => (
            <FileRow
              key={each.id}
              chosen={each}
              kinds={kinds}
              sending={sending}
              onRemove={() => onRemove(each.id)}
              onKind={(kind) => onKind(each.id, kind)}
            />
          ))}
        </ul>
      )}
      {extra > 0 && (
        <p role="alert" className="text-sm text-destructive">
          A transfer holds up to {maxFiles} files. Remove {extra}.
        </p>
      )}
      {first && rest.length === files.length - 1 && (
        <p className="text-sm text-muted-foreground">
          Available until{" "}
          {formatDate(expiryDateOf([first, ...rest], new Date()))}. Nobody can
          extend it.
        </p>
      )}
    </div>
  );
}

function FileRow({
  chosen,
  kinds,
  sending,
  onRemove,
  onKind,
}: {
  chosen: ChosenFile;
  kinds: readonly FileKind[];
  sending: boolean;
  onRemove: () => void;
  onKind: (kind: FileKind) => void;
}) {
  const { file, kind, problem, checking } = chosen;
  return (
    <li className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
      <span className="min-w-40 flex-1">
        <span className="block font-medium break-all">{file.name}</span>
        {problem ? (
          <span className="text-destructive">{problem}</span>
        ) : (
          <span className="text-muted-foreground">
            {checking ? "Checking…" : sizeText(file.size)}
          </span>
        )}
      </span>
      {sending ? (
        <UploadProgress {...chosen} />
      ) : (
        <>
          <Select
            value={kind ?? ""}
            onValueChange={(value) => onKind(value as FileKind)}
          >
            <SelectTrigger
              size="sm"
              className="w-44"
              aria-label={`What ${file.name} is`}
            >
              <SelectValue placeholder="What is it?" />
            </SelectTrigger>
            <SelectContent>
              {kinds.map((each) => (
                <SelectItem key={each} value={each}>
                  {fileKindLabel(each)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={`Remove ${file.name}`}
            onClick={onRemove}
          >
            <XMarkIcon aria-hidden className="size-4" />
          </Button>
        </>
      )}
    </li>
  );
}

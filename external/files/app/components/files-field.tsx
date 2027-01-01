import { XMarkIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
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
import type { FieldProps } from "./save-form";
import { tooManyFiles } from "../lib/send-checks";
import { UploadProgress } from "./upload-progress";

export function FilesField({
  field: { error, ...field },
  files,
  kinds,
  onAdd,
  onRemove,
  onKind,
  sending,
}: {
  field: FieldProps;
  files: readonly ChosenFile[];
  kinds: readonly FileKind[];
  onAdd: (files: Iterable<File>) => void;
  onRemove: (id: number) => void;
  onKind: (id: number, kind: FileKind) => void;
  sending: boolean;
}) {
  const passwords = useId();
  const input = useRef<HTMLInputElement>(null);
  const [first, ...rest] = files.flatMap(({ kind }) => (kind ? [kind] : []));
  return (
    <FormField
      {...field}
      group
      label="Files"
      error={tooManyFiles(files) ?? error}
    >
      {(control) => (
        <div className="flex flex-col gap-2">
          <input
            ref={input}
            aria-labelledby={control["aria-labelledby"]}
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
            id={control.id}
            aria-describedby={`${passwords} ${control["aria-describedby"]}`}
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
          <p id={passwords} className="text-sm text-muted-foreground">
            Remove any passwords first. We refuse files we can’t look inside,
            and ZIPs that hold programs, scripts or files that can have macros.
          </p>
          {files.length > 0 && (
            <ul
              aria-label="Files to send"
              className="divide-y rounded-md border"
            >
              {files.map((each) => (
                <FileRow
                  key={each.id}
                  chosen={each}
                  errorId={error ? control["aria-describedby"] : undefined}
                  kinds={kinds}
                  sending={sending}
                  onRemove={() => onRemove(each.id)}
                  onKind={(kind) => onKind(each.id, kind)}
                />
              ))}
            </ul>
          )}
          {first && rest.length === files.length - 1 && (
            <p className="text-sm text-muted-foreground">
              Available until{" "}
              {formatDate(expiryDateOf([first, ...rest], new Date()))}. Nobody
              can extend it.
            </p>
          )}
        </div>
      )}
    </FormField>
  );
}

function FileRow({
  chosen,
  errorId,
  kinds,
  sending,
  onRemove,
  onKind,
}: {
  chosen: ChosenFile;
  /** The `id` of the field's error, once it shows, for a file with no kind yet. */
  errorId?: string;
  kinds: readonly FileKind[];
  sending: boolean;
  onRemove: () => void;
  onKind: (kind: FileKind) => void;
}) {
  const { file, kind, problem, checking } = chosen;
  const problemId = useId();
  return (
    <li className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
      <span className="min-w-40 flex-1">
        <span className="block font-medium break-all">{file.name}</span>
        {problem ? (
          <span id={problemId} className="text-critical-text">
            {problem}
          </span>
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
              aria-required
              {...(errorId &&
                !kind &&
                !problem && {
                  "aria-invalid": true,
                  "aria-describedby": errorId,
                })}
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
            aria-describedby={problem && problemId}
            onClick={onRemove}
          >
            <XMarkIcon aria-hidden className="size-4" />
          </Button>
        </>
      )}
    </li>
  );
}

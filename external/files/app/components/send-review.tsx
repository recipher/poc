import { formatDate } from "@poc/ui/lib/date";

import type { Counterparty, Review } from "../data/files.server";
import { detailOf } from "../lib/counterparties";
import { expiryDateOf, type FileKind, fileKindLabel } from "../lib/file-kinds";
import { counterpartyTypes, sizeText } from "../lib/transfers";
import type { ChosenFile } from "../lib/use-send";
import { UploadProgress } from "./upload-progress";

/** Whom it's to, and what it's about, set apart from all the rest. */
export function SendingTo({
  counterparty,
  about,
}: {
  counterparty: Counterparty;
  about: string;
}) {
  return (
    <section
      aria-label="Sending to"
      className="rounded-md bg-muted p-4 text-sm"
    >
      <p className="text-muted-foreground">Sending to</p>
      <p className="text-xl font-semibold">{counterparty.name}</p>
      <p className="break-words text-muted-foreground">
        {counterpartyTypes[counterparty.type]} · {detailOf(counterparty)}
      </p>
      <p className="mt-2">{about}</p>
    </section>
  );
}

/** Everyone who can open it, by name where Files knows it, or by email. */
export function Openers({ openers }: { openers: Review["openers"] }) {
  const count = openers.length;
  return (
    <section aria-labelledby="openers" className="text-sm">
      <h3 id="openers" className="mb-1 font-medium">
        {count === 0
          ? "Nobody can open it yet"
          : `${count} ${count === 1 ? "person" : "people"} can open it`}
      </h3>
      <ul>
        {openers.map(({ name, email, role }) => (
          <li key={email} className="break-words">
            {name && `${name} `}
            <span className="text-muted-foreground">
              {email} · {role}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Each file, with its size and File kind, or how much has been uploaded. */
export function FilesToSend({
  files,
  sending,
}: {
  files: readonly ChosenFile[];
  sending: boolean;
}) {
  const [first, ...rest] = files.map(({ kind }) => kind as FileKind);
  return (
    <section aria-labelledby="files-to-send" className="text-sm">
      <h3 id="files-to-send" className="mb-1 font-medium">
        {files.length} {files.length === 1 ? "file" : "files"}
        {first &&
          `, available until ${formatDate(expiryDateOf([first, ...rest], new Date()))}`}
      </h3>
      <ul className="divide-y rounded-md border">
        {files.map((each) => (
          <li
            key={each.id}
            className="flex flex-wrap items-center justify-between gap-x-4 px-3 py-2"
          >
            <span className="break-all">{each.file.name}</span>
            <span className="shrink-0 text-muted-foreground">
              {sending ? (
                <UploadProgress {...each} />
              ) : (
                `${fileKindLabel(each.kind!)} · ${sizeText(each.file.size)}`
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

import { Moment } from "@poc/ui/components/moment";

import type { OwnCopies as OwnCopiesRecord } from "../data/files.server";
import { fileKindLabel } from "../lib/file-kinds";
import { ourName } from "../lib/your-files";
import { DeleteCopies } from "./mistakes";

export function OwnCopies({
  copies,
  named,
}: {
  copies: readonly OwnCopiesRecord[];
  named: boolean;
}) {
  if (copies.length === 0) return null;
  return (
    <section aria-labelledby="copies" className="flex flex-col gap-3">
      <h2 id="copies" className="text-lg font-semibold">
        Copies to delete
      </h2>
      <ul className="flex flex-col gap-3">
        {copies.map(
          ({
            id,
            counterparty,
            operationsTeam,
            sentAt,
            files,
            answer,
            erased,
          }) => (
            <li key={id}>
              <DeleteCopies
                id={id}
                side="counterparty"
                answer={answer}
                erased={erased}
              >
                <p>
                  From {ourName(operationsTeam)} · <Moment at={sentAt} uk />
                  {named && ` · For ${counterparty.name}`}
                </p>
                <ul>
                  {files.map((file) => (
                    <li key={file.id}>
                      {fileKindLabel(file.kind)} · You downloaded it{" "}
                      <Moment at={file.downloadedAt} uk />
                    </li>
                  ))}
                </ul>
              </DeleteCopies>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

import type { OwnCopies as OwnCopiesRecord } from "../data/files.server";
import { fileKindLabel } from "../lib/file-kinds";
import { ukTimeText } from "../lib/uk-time";
import { ourName } from "../lib/your-files";
import { DeleteCopies } from "./mistakes";

/**
 * "Copies to delete", first on a Counterparty's page while there are any.
 * `named` when the User has several Counterparties to tell apart.
 */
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
                  From {ourName(operationsTeam)} · {ukTimeText(sentAt)}
                  {named && ` · For ${counterparty.name}`}
                </p>
                <ul>
                  {files.map((file) => (
                    <li key={file.id}>
                      {fileKindLabel(file.kind)} · You downloaded it{" "}
                      {ukTimeText(file.downloadedAt)}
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

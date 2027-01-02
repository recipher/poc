import { ReceiptPercentIcon } from "@heroicons/react/20/solid";
import { AppHeader } from "@poc/chrome/components/app-header";
import { NothingYet } from "@poc/ui/patterns/empty-state";

import { expenseNoun } from "../lib/nouns";

export function meta() {
  return [{ title: "Expenses" }];
}

/** Expenses' one page, until it holds any. */
export default function Home() {
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader label="Expenses" />
      <main className="flex flex-1 flex-col p-6">
        <NothingYet icon={ReceiptPercentIcon} noun={expenseNoun} />
      </main>
    </div>
  );
}

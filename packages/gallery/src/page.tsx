/** The gallery’s page: a list of examples, and the chosen one in a frame. */
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Label } from "@poc/ui/components/label";
import { Switch } from "@poc/ui/components/switch";
import { applyTheme, listExamples, preferredTheme } from "./examples.ts";
import type { Theme } from "./examples.ts";
import { isOnAPhone, phoneWidth } from "./on-a-phone.ts";
import "./gallery.css";

interface View {
  example: string;
  theme: Theme;
}

function addressOf(page: string, view: View) {
  return `${page}?${new URLSearchParams({ ...view })}`;
}

function Gallery({ examples, initial }: { examples: string[]; initial: View }) {
  const [view, setView] = useState(initial);
  const stage = addressOf("/stage.html", view);

  function show(next: View) {
    // The address keeps the view through the reload that follows an edit.
    history.replaceState(null, "", addressOf("/", next));
    applyTheme(next.theme);
    setView(next);
  }

  const files = Map.groupBy(examples, (id) => id.slice(0, id.lastIndexOf("/")));
  return (
    <div className="flex h-dvh">
      <div className="flex w-60 shrink-0 flex-col border-r">
        <div className="flex items-center justify-between border-b p-4">
          <h1 className="font-medium">Gallery</h1>
          <Label>
            Dark
            <Switch
              checked={view.theme === "dark"}
              onCheckedChange={(dark) =>
                show({ ...view, theme: dark ? "dark" : "light" })
              }
            />
          </Label>
        </div>
        <nav aria-label="Examples" className="overflow-y-auto p-4 text-sm">
          {[...files].map(([file, ids]) => (
            <section key={file} className="mb-4">
              <h2 className="mb-1 text-muted-foreground">{file}</h2>
              {ids.map((id) => (
                <a
                  key={id}
                  href={addressOf("/", { ...view, example: id })}
                  aria-label={`${file} ${id.slice(file.length + 1)}`}
                  aria-current={id === view.example ? "page" : undefined}
                  className="block rounded-md px-2 py-1 hover:bg-muted aria-[current]:bg-muted aria-[current]:font-medium"
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey) return;
                    event.preventDefault();
                    show({ ...view, example: id });
                  }}
                >
                  {id.slice(file.length + 1)}
                </a>
              ))}
            </section>
          ))}
        </nav>
      </div>
      {/* A frame, so that an open dialog covers its example, not the list. */}
      <iframe
        key={stage}
        src={stage}
        title={view.example}
        className={isOnAPhone(view.example) ? undefined : "flex-1"}
        style={isOnAPhone(view.example) ? { width: phoneWidth } : undefined}
      />
    </div>
  );
}

const examples = await listExamples();
const address = new URLSearchParams(location.search);
const initial: View = {
  example: address.get("example") ?? examples[0],
  theme: (address.get("theme") as Theme | null) ?? preferredTheme(),
};
applyTheme(initial.theme);
createRoot(document.getElementById("root")!).render(
  <Gallery examples={examples} initial={initial} />,
);

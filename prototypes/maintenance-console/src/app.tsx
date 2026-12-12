// PROTOTYPE, throwaway. Three variants of a Maintenance console that runs
// outside the suite, switchable via ?variant= (A, B, C): it needs no Shell,
// Auth0 or FGA, only the operator's AWS credentials, and writes the SSM
// switch and the subscribers' mappings directly. Here every stage is an
// in-memory stub, reset on reload.

import { CommandLineIcon, ServerStackIcon } from "@heroicons/react/16/solid";
import { useEffect, useState } from "react";

import { type Command, parameter, run, seed, type Stage } from "./model.ts";
import { PrototypeSwitcher } from "./switcher.tsx";
import { Button, cx } from "./ui.tsx";
import { Board } from "./variants/a-board.tsx";
import { Runbook } from "./variants/b-runbook.tsx";
import { UsersEye } from "./variants/c-users-eye.tsx";

const variants = [
  { key: "A", name: "Control board", Component: Board },
  { key: "B", name: "Runbook timeline", Component: Runbook },
  { key: "C", name: "Users’ eye view", Component: UsersEye },
];

const param = () => new URLSearchParams(location.search).get("variant") ?? "A";

export function App() {
  const [now, setNow] = useState(() => new Date());
  const [stages, setStages] = useState(() => seed(new Date()));
  const [stageName, setStageName] = useState("production");
  const [variant, setVariant] = useState(param);
  const [panel, setPanel] = useState(false);

  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 30_000);
    const pop = () => setVariant(param());
    window.addEventListener("popstate", pop);
    return () => {
      clearInterval(tick);
      window.removeEventListener("popstate", pop);
    };
  }, []);

  const stage = stages[stageName];
  const exec = (c: Command) => {
    const at = new Date();
    setNow(at);
    setStages((s) => ({ ...s, [stageName]: run(s[stageName], c, at) }));
  };
  const choose = (key: string) => {
    const url = new URL(location.href);
    url.searchParams.set("variant", key);
    history.replaceState(null, "", url);
    setVariant(key);
  };
  const V = (variants.find((v) => v.key === variant) ?? variants[0]).Component;

  return (
    <div className="min-h-screen pb-24">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-zinc-200 bg-white px-4 py-3 sm:px-6 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-2">
          <ServerStackIcon className="size-5 text-zinc-500" />
          <span className="font-semibold">Maintenance console</span>
          <span className="hidden text-sm text-zinc-500 sm:inline">Pock platform operations</span>
        </div>
        <div className="flex rounded-md border border-zinc-200 p-0.5 dark:border-zinc-700" role="radiogroup" aria-label="Stage">
          {Object.keys(stages).map((n) => (
            <button
              key={n}
              role="radio"
              aria-checked={n === stageName}
              onClick={() => setStageName(n)}
              className={cx(
                "h-8 rounded px-3 text-sm font-medium",
                n === stageName ? (n === "production" ? "bg-red-600 text-white" : "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900") : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800",
              )}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-3 text-xs text-zinc-500">
          <span title="Runs outside the suite: it needs no Shell, Auth0 or FGA">AWS SSO · poc-operator · eu-west-2</span>
          <Button className="h-8" onClick={() => setPanel((p) => !p)} aria-pressed={panel}>
            <CommandLineIcon />
            Switch and calls
          </Button>
        </div>
      </header>
      <p className="bg-fuchsia-50 px-4 py-1 text-center text-xs text-fuchsia-900 sm:px-6 dark:bg-fuchsia-950 dark:text-fuchsia-100">
        Prototype: every stage is a stub in this tab. Nothing reaches SSM or Lambda, and a reload resets it.
      </p>
      <V key={stageName} stage={stage} now={now} exec={exec} />
      {panel && <StatePanel stage={stage} onClose={() => setPanel(false)} />}
      <PrototypeSwitcher variants={variants} current={variant} onChange={choose} />
    </div>
  );
}

/** The parameter's raw value and the calls each action made: the state laid bare. */
function StatePanel({ stage, onClose }: { stage: Stage; onClose: () => void }) {
  return (
    <aside className="fixed inset-y-0 right-0 z-30 flex w-full max-w-md flex-col border-l border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <h2 className="font-semibold">Switch and calls</h2>
        <Button tone="ghost" onClick={onClose}>
          Close
        </Button>
      </div>
      <div className="grid gap-5 overflow-auto p-4 pb-24 text-sm">
        <section>
          <h3 className="mb-1 font-medium">{parameter(stage.name)}</h3>
          <pre className="overflow-x-auto rounded-md bg-zinc-100 p-3 text-xs dark:bg-zinc-800">{JSON.stringify(stage.sw, null, 2)}</pre>
        </section>
        <section>
          <h3 className="mb-1 font-medium">Event source mappings</h3>
          <pre className="overflow-x-auto rounded-md bg-zinc-100 p-3 text-xs dark:bg-zinc-800">
            {Object.entries(stage.mappings)
              .map(([n, e]) => `${n.padEnd(20)} ${e === undefined ? "(none on this stage)" : e ? "Enabled" : "Disabled"}`)
              .join("\n")}
          </pre>
        </section>
        <section>
          <h3 className="mb-1 font-medium">Calls made</h3>
          {stage.log.length === 0 && <p className="text-zinc-500">None yet.</p>}
          <ol className="grid gap-3">
            {stage.log.map((l) => (
              <li key={l.at + l.action}>
                <p className="font-medium">
                  {l.action} <span className="font-normal text-zinc-500">· {new Date(l.at).toLocaleTimeString()}</span>
                </p>
                <ol className="mt-1 list-decimal pl-5 font-mono text-xs">
                  {l.calls.map((c, i) => (
                    <li key={i}>
                      {c.service} {c.text}
                    </li>
                  ))}
                </ol>
                {l.notes.map((n) => (
                  <p key={n} className="text-xs text-zinc-500">
                    {n}
                  </p>
                ))}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </aside>
  );
}

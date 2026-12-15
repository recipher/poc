/**
 * PROTOTYPE, throwaway (#803): ways for a Worker to ask for Leave for
 * an Arrival and see what's left, and for an Approver to decide it.
 * `?variant=A|B|C|D`, `?scene=` and `?as=worker|approver`; changing variant or
 * scene starts it afresh, changing who you are keeps what was done.
 */
import { useSearchParams } from "react-router";

import { PrototypeSwitcher } from "../prototype-switcher";
import { scenes, worker } from "./model";
import { StoreProvider } from "./store";
import { VariantA, VariantD } from "./variant-a";
import { VariantB } from "./variant-b";
import { VariantC } from "./variant-c";

const variants = [
  { key: "A", name: "Cards and one dialog", View: VariantA },
  { key: "B", name: "A panel an arrival", View: VariantB },
  { key: "C", name: "A plan, sent together", View: VariantC },
  { key: "D", name: "Chosen: A, with C’s grouped decision", View: VariantD },
];

export function ArrivalLeavePrototype() {
  const [params, setParams] = useSearchParams();
  const { key, View } =
    variants.find((v) => v.key === params.get("variant")) ?? variants[0]!;
  const scene = scenes.find((s) => s.key === params.get("scene")) ?? scenes[0]!;
  const approver = params.get("as") === "approver";
  const set = (name: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(name, value);
        return next;
      },
      { replace: true },
    );
  const pill = (on: boolean) =>
    `rounded-full px-3 py-1 ${on ? "bg-white text-black" : "hover:bg-white/20"}`;
  return (
    <>
      <div className="flex flex-wrap items-center gap-1 bg-black px-4 py-2 text-xs text-white">
        {scenes.map((s) => (
          <button
            key={s.key}
            type="button"
            className={pill(s === scene)}
            onClick={() => set("scene", s.key)}
          >
            {s.name}
          </button>
        ))}
        <span className="mx-3 opacity-50">|</span>
        <button
          type="button"
          className={pill(!approver)}
          onClick={() => set("as", "worker")}
        >
          As {worker}
        </button>
        <button
          type="button"
          className={pill(approver)}
          onClick={() => set("as", "approver")}
        >
          As an Approver
        </button>
        <span className="w-full pt-1 opacity-70">
          Today is {scene.today}. {scene.hint}
        </span>
      </div>
      <StoreProvider key={key + scene.key} scene={scene}>
        <View key={String(approver)} approver={approver} />
      </StoreProvider>
      <PrototypeSwitcher variants={variants} />
    </>
  );
}

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

/**
 * Presses a button in `children` as they appear, for a part that opens a
 * menu, popover or dialog and takes no `defaultOpen`.
 */
export function Opened({
  button = "button",
  children,
}: {
  /** A CSS selector, where it isn't the first button. */
  button?: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Once the parts have run their own effects, such as finding a phone.
    const timer = setTimeout(() => {
      const trigger = box.current!.querySelector<HTMLElement>(button);
      if (!trigger) throw new Error(`There’s no “${button}” to press.`);
      // A menu opens as the button goes down, the others on the click.
      trigger.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      trigger.click();
    });
    return () => clearTimeout(timer);
  }, [button]);
  return (
    <div ref={box} className="contents">
      {children}
    </div>
  );
}

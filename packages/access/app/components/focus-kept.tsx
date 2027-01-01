"use client";

import { aroundControl, focusNearest } from "@poc/ui/lib/focus";
import { useEffect, useRef } from "react";

/**
 * Around a button that goes once what it does has worked, such as "Try again":
 * if it was pressed, focus moves to the nearest place that stays.
 */
export function FocusKept({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);

  useEffect(() => {
    const around = aroundControl(box.current);
    return () => {
      if (pressed.current) focusNearest(around);
    };
  }, []);

  return (
    <div
      ref={box}
      className={className}
      onClickCapture={() => {
        pressed.current = true;
      }}
    >
      {children}
    </div>
  );
}

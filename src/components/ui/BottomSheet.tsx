"use client";

import { useCallback, useRef, useState } from "react";

const COLLAPSED_VH = 42;
const EXPANDED_VH = 88;

export function BottomSheet({ children }: { children: React.ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const dragStart = useRef<number | null>(null);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    dragStart.current = e.clientY;
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    if (dragStart.current === null) return;
    const dy = e.clientY - dragStart.current;
    dragStart.current = null;
    if (dy < -40) setExpanded(true);
    else if (dy > 40) setExpanded(false);
    else setExpanded((v) => !v); // treat small movement as a tap on the handle
  }, []);

  return (
    <div
      data-testid="bottom-sheet"
      className="fixed inset-x-0 bottom-0 z-[1000] flex flex-col rounded-t-2xl border-cafe-border border-t bg-cafe-surface shadow-[0_-4px_16px_rgba(120,80,40,0.12)] transition-[height] duration-300 lg:hidden"
      style={{ height: `${expanded ? EXPANDED_VH : COLLAPSED_VH}vh` }}
    >
      <button
        type="button"
        aria-label={expanded ? "Collapse list" : "Expand list"}
        className="flex w-full cursor-grab touch-none justify-center py-3"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
      >
        <span className="h-1.5 w-10 rounded-full bg-cafe-border" />
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}

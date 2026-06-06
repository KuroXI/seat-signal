"use client";

import { useEffect } from "react";

export function Toast({
  message,
  tone,
  onDismiss,
}: {
  message: string;
  tone: "success" | "error";
  onDismiss: () => void;
}) {
  useEffect(() => {
    const t = setTimeout(onDismiss, 3500);
    return () => clearTimeout(t);
  }, [onDismiss]);
  return (
    <div
      data-testid="toast"
      className={`fixed bottom-24 left-1/2 z-[1300] -translate-x-1/2 rounded-full px-4 py-2 text-sm shadow-lg lg:bottom-8 ${
        tone === "success"
          ? "bg-cafe-primary text-cafe-surface"
          : "bg-cafe-terracotta text-cafe-surface"
      }`}
    >
      {message}
    </div>
  );
}

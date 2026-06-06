"use client";

import { useState } from "react";

export function ShareButton({ title, url }: { title: string; url?: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const shareUrl = url ?? window.location.href;
    if (navigator.share) {
      await navigator.share({ title, url: shareUrl }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      type="button"
      onClick={share}
      className="rounded-full border border-cafe-border bg-cafe-surface px-4 py-1.5 text-cafe-primary text-sm font-semibold"
    >
      {copied ? "Link copied ✓" : "Share"}
    </button>
  );
}

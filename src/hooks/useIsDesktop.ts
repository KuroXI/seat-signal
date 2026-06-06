"use client";

import { useEffect, useState } from "react";

// Tailwind's `lg` breakpoint. Modals (Dialog/Drawer) can't be gated by CSS
// alone — they portal out of the layout — so we branch on a matchMedia query.
const DESKTOP_QUERY = "(min-width: 1024px)";

export function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia(DESKTOP_QUERY);
    const update = () => setIsDesktop(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);

  return isDesktop;
}

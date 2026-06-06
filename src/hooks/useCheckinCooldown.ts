"use client";

import { CHECKIN_COOLDOWN_MIN } from "@/lib/constants";

const key = (spotId: string) => `seatsignal-cooldown-${spotId}`;

/** Client-side mirror of the server cooldown so users learn the rule before a 429. */
export function isOnCooldown(spotId: string): boolean {
  if (typeof window === "undefined") return false;
  const raw = window.localStorage.getItem(key(spotId));
  if (!raw) return false;
  const last = Number(raw);
  return (
    Number.isFinite(last) && Date.now() - last < CHECKIN_COOLDOWN_MIN * 60_000
  );
}

export function markCheckedIn(spotId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key(spotId), String(Date.now()));
  } catch {
    // storage blocked — server still enforces
  }
}

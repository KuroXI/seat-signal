import { createHash } from "node:crypto";
import { env } from "@/env";
import { db } from "@/server/db";

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export async function createTRPCContext(opts: { headers: Headers }) {
  const ip =
    opts.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  return {
    db,
    ipHash: sha256(ip + env.IP_HASH_SALT),
    deviceId: opts.headers.get("x-device-id"),
    // buildServices() composition root lands here in Plan 2 when the first
    // service class exists.
  };
}

export type Context = Awaited<ReturnType<typeof createTRPCContext>>;

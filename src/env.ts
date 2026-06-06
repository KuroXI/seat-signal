import { z } from "zod";

const serverSchema = z.object({
  DATABASE_URL: z.url(),
  IP_HASH_SALT: z.string().min(16),
  CRON_SECRET: z.string().min(16),
  OVERPASS_ENDPOINT: z.url().default("https://overpass-api.de/api/interpreter"),
});

const clientSchema = z.object({
  NEXT_PUBLIC_DEFAULT_LAT: z.coerce.number().default(14.5995),
  NEXT_PUBLIC_DEFAULT_LON: z.coerce.number().default(120.9842),
  NEXT_PUBLIC_APP_NAME: z.string().default("SeatSignal"),
});

// Server-side env — import only from server code.
export const env = serverSchema.parse(process.env);

// Client-safe env — NEXT_PUBLIC_* is inlined at build time, so list keys explicitly.
export const clientEnv = clientSchema.parse({
  NEXT_PUBLIC_DEFAULT_LAT: process.env.NEXT_PUBLIC_DEFAULT_LAT,
  NEXT_PUBLIC_DEFAULT_LON: process.env.NEXT_PUBLIC_DEFAULT_LON,
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
});

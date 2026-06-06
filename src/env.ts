import "server-only";
import { z } from "zod";

const serverSchema = z.object({
  DATABASE_URL: z.url(),
  IP_HASH_SALT: z.string().min(32),
  CRON_SECRET: z.string().min(16),
  OVERPASS_ENDPOINT: z.url().default("https://overpass-api.de/api/interpreter"),
});

// Server-side env — import only from server code.
export const env = serverSchema.parse(process.env);

import { z } from "zod";

const clientSchema = z.object({
  NEXT_PUBLIC_DEFAULT_LAT: z.coerce.number().default(14.5995),
  NEXT_PUBLIC_DEFAULT_LON: z.coerce.number().default(120.9842),
  NEXT_PUBLIC_APP_NAME: z.string().default("SeatSignal"),
});

// NEXT_PUBLIC_* is inlined at build time, so list keys explicitly.
export const clientEnv = clientSchema.parse({
  NEXT_PUBLIC_DEFAULT_LAT: process.env.NEXT_PUBLIC_DEFAULT_LAT,
  NEXT_PUBLIC_DEFAULT_LON: process.env.NEXT_PUBLIC_DEFAULT_LON,
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
});

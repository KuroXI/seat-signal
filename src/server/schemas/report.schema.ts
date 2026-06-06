import { z } from "zod";

export const checkInSchema = z
  .object({
    spotId: z.uuid(),
    seats: z.enum(["empty", "half", "full"]),
    noise: z.enum(["quiet", "moderate", "loud"]),
    outlets: z.enum(["yes", "no"]),
    reporterLat: z.number().min(-90).max(90).optional(),
    reporterLon: z.number().min(-180).max(180).optional(),
  })
  .refine(
    (d) => (d.reporterLat === undefined) === (d.reporterLon === undefined),
    {
      message: "reporterLat and reporterLon must be provided together",
    },
  );

export const historySchema = z.object({ spotId: z.uuid() });

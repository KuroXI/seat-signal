import { z } from "zod";

export const viewportSchema = z
  .object({
    south: z.number().min(-90).max(90),
    west: z.number().min(-180).max(180),
    north: z.number().min(-90).max(90),
    east: z.number().min(-180).max(180),
    // MapLibre reports fractional zoom levels (e.g. 14.73) — do not require int.
    zoom: z.number().min(0).max(22),
  })
  .refine((b) => b.north > b.south && b.east > b.west, {
    message: "bbox must have north > south and east > west",
  });

export const spotIdSchema = z.object({ id: z.uuid() });

export const addSpotSchema = z.object({
  name: z.string().trim().min(2).max(80),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  amenity: z.enum(["cafe", "library", "coworking", "other"]),
});

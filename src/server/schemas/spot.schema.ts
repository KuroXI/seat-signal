import { z } from "zod";

export const viewportSchema = z
  .object({
    south: z.number().min(-90).max(90),
    west: z.number().min(-180).max(180),
    north: z.number().min(-90).max(90),
    east: z.number().min(-180).max(180),
    zoom: z.number().int().min(0).max(22),
  })
  .refine((b) => b.north > b.south && b.east > b.west, {
    message: "bbox must have north > south and east > west",
  });

export const spotIdSchema = z.object({ id: z.uuid() });

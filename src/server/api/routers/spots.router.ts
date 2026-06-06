import { spotIdSchema, viewportSchema } from "@/server/schemas/spot.schema";
import { createTRPCRouter, publicProcedure } from "../trpc";

export const spotsRouter = createTRPCRouter({
  getInViewport: publicProcedure
    .input(viewportSchema)
    .query(({ ctx, input }) => ctx.services.spots.listInBounds(input)),
  getById: publicProcedure
    .input(spotIdSchema)
    .query(({ ctx, input }) => ctx.services.spots.getById(input.id)),
  seedViewport: publicProcedure
    .input(viewportSchema)
    .mutation(({ ctx, input }) => ctx.services.spots.seedViewport(input)),
});

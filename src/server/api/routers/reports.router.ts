import { historySchema } from "@/server/schemas/report.schema";
import { createTRPCRouter, publicProcedure } from "../trpc";

export const reportsRouter = createTRPCRouter({
  getHistory: publicProcedure
    .input(historySchema)
    .query(({ ctx, input }) => ctx.services.reports.getHistory(input.spotId)),
});

import { checkInSchema } from "@/server/schemas/report.schema";
import { createTRPCRouter, rateLimitedProcedure } from "../trpc";

export const checkinRouter = createTRPCRouter({
  submit: rateLimitedProcedure.input(checkInSchema).mutation(({ ctx, input }) =>
    ctx.services.reports.submit(input, {
      deviceId: ctx.deviceId,
      ipHash: ctx.ipHash,
    }),
  ),
});

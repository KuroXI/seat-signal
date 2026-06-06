import { sql } from "drizzle-orm";
import { createTRPCRouter, publicProcedure } from "./trpc";

export const appRouter = createTRPCRouter({
  health: publicProcedure.query(async ({ ctx }) => {
    const result = await ctx.db.execute(sql`select 1 as ok`);
    const first = Array.isArray(result) ? result[0] : result.rows[0];
    return { ok: first?.ok === 1, time: new Date() };
  }),
});

export type AppRouter = typeof appRouter;

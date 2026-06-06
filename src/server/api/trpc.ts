import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { MAX_REPORTS_PER_IP_PER_HOUR } from "@/lib/constants";
import type { Context } from "./context";

const t = initTRPC.context<Context>().create({ transformer: superjson });

export const createTRPCRouter = t.router;
export const publicProcedure = t.procedure;

// Global per-IP cap, enforced in middleware (the ledger is the reports table).
// Contextual limits (per-spot, per-device) live in the services where input is parsed.
export const rateLimitedProcedure = publicProcedure.use(
  async ({ ctx, next }) => {
    const hourAgo = new Date(Date.now() - 3_600_000);
    const used = await ctx.services.reports.countIpReportsSince(
      ctx.ipHash,
      hourAgo,
    );
    if (used >= MAX_REPORTS_PER_IP_PER_HOUR) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "Hourly limit reached — try again later",
      });
    }
    return next();
  },
);

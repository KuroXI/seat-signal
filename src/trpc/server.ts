import "server-only";
import { headers } from "next/headers";
import { createTRPCContext } from "@/server/api/context";
import { appRouter } from "@/server/api/root";

export async function serverCaller() {
  const ctx = await createTRPCContext({ headers: await headers() });
  return appRouter.createCaller(ctx);
}

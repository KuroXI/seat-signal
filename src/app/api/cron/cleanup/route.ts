import { env } from "@/env";
import { db } from "@/server/db";
import { ReportRepository } from "@/server/repositories/report.repository";
import { SeededTileRepository } from "@/server/repositories/seeded-tile.repository";
import { MaintenanceService } from "@/server/services/maintenance.service";

export async function GET(req: Request): Promise<Response> {
  const auth = req.headers.get("authorization");
  if (auth !== `Bearer ${env.CRON_SECRET}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const service = new MaintenanceService(
    new ReportRepository(db),
    new SeededTileRepository(db),
  );
  const result = await service.cleanup();
  return Response.json({ ok: true, ...result });
}

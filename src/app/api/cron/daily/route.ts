import { runDailyJob } from "@/lib/services";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function handle(req: Request): Promise<Response> {
  const expected = `Bearer ${process.env.CRON_SECRET ?? "demo-cron"}`;
  if (req.headers.get("authorization") !== expected) {
    return Response.json({ error: "No autorizado" }, { status: 401 });
  }
  return Response.json(await runDailyJob());
}

export const GET = handle;
export const POST = handle;

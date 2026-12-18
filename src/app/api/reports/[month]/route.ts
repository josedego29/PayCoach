import { cookies } from "next/headers";
import { isValidMonth } from "@/lib/domain/logic";
import { getTrainer, monthlyReportCsv } from "@/lib/services";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ month: string }> }): Promise<Response> {
  const trainerId = (await cookies()).get("demo_trainer")?.value;
  const trainer = trainerId ? getTrainer(trainerId) : null;
  if (!trainer) return Response.json({ error: "Elegí un entrenador primero" }, { status: 401 });

  const { month } = await ctx.params;
  if (!isValidMonth(month)) return Response.json({ error: "El mes debe tener el formato AAAA-MM" }, { status: 400 });

  // BOM UTF-8 para que Excel lea las tildes.
  return new Response("\uFEFF" + monthlyReportCsv(trainer.id, month), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="paycoach-${month}.csv"`,
    },
  });
}

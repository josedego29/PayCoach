import { WebhookPayloadError, getPaymentProvider } from "@/lib/payments/mock-gateway";
import { InvalidSignatureError } from "@/lib/payments/types";
import { processWebhookEvent } from "@/lib/payments/webhook";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request): Promise<Response> {
  // Cuerpo crudo: la firma se calcula sobre los bytes exactos, no sobre el JSON re-serializado.
  const rawBody = await req.text();
  try {
    const event = getPaymentProvider().verifyWebhook(rawBody, req.headers);
    const { duplicate } = processWebhookEvent(event);
    return Response.json(duplicate ? { received: true, duplicate: true } : { received: true });
  } catch (err) {
    if (err instanceof InvalidSignatureError) return Response.json({ error: "Firma inválida" }, { status: 401 });
    if (err instanceof WebhookPayloadError) return Response.json({ error: err.message }, { status: 400 });
    throw err;
  }
}

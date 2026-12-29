import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/config/env";
import { parseBody } from "@/lib/server/api-helpers";
import { redeemTicket } from "@/lib/server/services/session-ticket.service";
import { readSignedId } from "@/lib/server/signature";
import { redeemTicketSchema } from "@/lib/validation/session";

/** Only for the gateway: the answer holds the password of the host. Its signature is what lets it in. */
export async function POST(request: NextRequest) {
  const body = await request.text();
  if (!env.GATEWAY_SECRET || !readSignedId(env.GATEWAY_SECRET, request.headers, body)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = parseBody(redeemTicketSchema, JSON.parse(body));
  if (!parsed.success) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const session = redeemTicket(parsed.data.ticket);
  if (!session) return NextResponse.json({ error: "This ticket was used or is too old" }, { status: 410 });
  return NextResponse.json({ data: session }, { headers: { "Cache-Control": "no-store" } });
}

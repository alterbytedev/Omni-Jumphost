import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/config/env";
import { parseBody } from "@/lib/server/api-helpers";
import { sessionsWithoutAccess } from "@/lib/server/services/live-session.service";
import { readSignedId } from "@/lib/server/signature";
import { sessionCheckSchema } from "@/lib/validation/session";

/** Only for the gateway: which running sessions have to end. Its signature is what lets it in. */
export async function POST(request: NextRequest) {
  const body = await request.text();
  if (!env.GATEWAY_SECRET || !readSignedId(env.GATEWAY_SECRET, request.headers, body)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = parseBody(sessionCheckSchema, JSON.parse(body));
  if (!parsed.success) return NextResponse.json({ error: parsed.error }, { status: 400 });
  return NextResponse.json({ data: { end: await sessionsWithoutAccess(parsed.data.sessions) } });
}

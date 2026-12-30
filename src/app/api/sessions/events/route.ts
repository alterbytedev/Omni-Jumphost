import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/config/env";
import { parseBody } from "@/lib/server/api-helpers";
import { logSessionEvent } from "@/lib/server/services/session-log.service";
import { readSignedId } from "@/lib/server/signature";
import { sessionEventSchema } from "@/lib/validation/session";

/** Only for the gateway: what happened in a session, for the activity log. Its signature is what lets it in. */
export async function POST(request: NextRequest) {
  const body = await request.text();
  if (!env.GATEWAY_SECRET || !readSignedId(env.GATEWAY_SECRET, request.headers, body)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = parseBody(sessionEventSchema, JSON.parse(body));
  if (!parsed.success) return NextResponse.json({ error: parsed.error }, { status: 400 });
  await logSessionEvent(parsed.data);
  return NextResponse.json({ data: null });
}

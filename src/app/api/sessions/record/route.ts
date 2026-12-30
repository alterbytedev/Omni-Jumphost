import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/config/env";
import { parseBody } from "@/lib/server/api-helpers";
import { saveRecordingPart } from "@/lib/server/services/session-log.service";
import { readSignedId } from "@/lib/server/signature";
import { recordingPartSchema } from "@/lib/validation/session";

/** Only for the gateway: a part of the recording of a terminal. Its signature is what lets it in. */
export async function POST(request: NextRequest) {
  const body = await request.text();
  if (!env.GATEWAY_SECRET || !readSignedId(env.GATEWAY_SECRET, request.headers, body)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = parseBody(recordingPartSchema, JSON.parse(body));
  if (!parsed.success) return NextResponse.json({ error: parsed.error }, { status: 400 });
  await saveRecordingPart(parsed.data);
  return NextResponse.json({ data: null });
}

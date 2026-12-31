import { NextResponse } from "next/server";
import { withPermissionAndRateLimit } from "@/lib/server/api-helpers";
import { openScreenRecording } from "@/lib/server/services/screen-recordings";
import { hasScreenRecording } from "@/lib/server/services/session-log.service";
import { getActiveTenant } from "@/lib/server/tenant";

/** The file of a screen recording of the own tenant, for the player on its page. That page writes down who watched. */
export const GET = withPermissionAndRateLimit(["tenant:activity"], async (_request, user, context: { params: Promise<{ id: string }> }) => {
  const { id } = await context.params;
  const file = (await hasScreenRecording((await getActiveTenant(user)).id, id)) ? await openScreenRecording(id) : null;
  if (!file) return NextResponse.json({ error: "This recording does not exist" }, { status: 404 });
  return new NextResponse(file.stream, {
    headers: { "Content-Type": "application/octet-stream", "Content-Length": String(file.size), "Cache-Control": "no-store" },
  });
});

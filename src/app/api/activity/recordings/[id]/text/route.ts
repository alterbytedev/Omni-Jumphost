import { NextResponse } from "next/server";
import { withPermissionAndRateLimit } from "@/lib/server/api-helpers";
import { logActivity } from "@/lib/server/services/activity.service";
import { readRecording } from "@/lib/server/services/session-log.service";
import { getActiveTenant } from "@/lib/server/tenant";
import { plainText } from "@/lib/transcript";

/** All that a recorded terminal printed, as a text file. */
export const GET = withPermissionAndRateLimit(["tenant:activity"], async (_request, user, context: { params: Promise<{ id: string }> }) => {
  const { id } = await context.params;
  const tenant = await getActiveTenant(user);
  const recording = await readRecording(tenant.id, id);
  if (!recording || recording.screen) return NextResponse.json({ error: "This recording does not exist" }, { status: 404 });
  const { actor, hostName, startedAt, events } = recording;
  await logActivity({ tenant, user }, "recording.downloaded", `downloaded the session of ${actor} with “${hostName}” as a text file`, { recordingId: id });
  const name = `${hostName.replace(/[^\w.-]+/g, "-")}-${startedAt.toISOString().slice(0, 16).replace(":", "")}.txt`;
  return new NextResponse(plainText(events), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
});

import { NextResponse } from "next/server";
import { withPermissionAndRateLimit } from "@/lib/server/api-helpers";
import { RuleError } from "@/lib/server/rules";
import { openCopy } from "@/lib/server/services/recording-copy.service";
import { openScreenRecording } from "@/lib/server/services/screen-recordings";
import { hasScreenRecording } from "@/lib/server/services/session-log.service";
import { getActiveTenant } from "@/lib/server/tenant";

const notThere = () => NextResponse.json({ error: "This recording does not exist" }, { status: 404 });

/** The file of a screen recording of the own tenant, for the player on its page. That page writes down who watched. */
export const GET = withPermissionAndRateLimit(["tenant:activity"], async (_request, user, context: { params: Promise<{ id: string }> }) => {
  const { id } = await context.params;
  const tenantId = (await getActiveTenant(user)).id;
  if (!(await hasScreenRecording(tenantId, id))) return notThere();
  let file: { stream: ReadableStream; size?: number } | null;
  try {
    // The local file, or its copy on the remote storage.
    file = (await openScreenRecording(id)) ?? (await openCopy(tenantId, id));
  } catch (error) {
    if (!(error instanceof RuleError)) throw error;
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
  if (!file) return notThere();
  return new NextResponse(file.stream, {
    headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store", ...(file.size !== undefined && { "Content-Length": String(file.size) }) },
  });
});
